import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import * as vscode from "vscode";
import { BackendApiClient } from "./apiClient";
import type { BackendSnapshot } from "../panel/types";

interface BackendPaths {
  rootDir: string;
  serverScript: string;
  requirementsFile: string | null;
  activationPromptFile: string | null;
  logFile: string;
}

export class BackendManager implements vscode.Disposable {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private ensuredDeps = false;
  private snapshot: BackendSnapshot;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
  ) {
    this.snapshot = {
      state: "stopped",
      source: "none",
      port: this.port,
      pid: null,
      pythonCommand: null,
      baseUrl: this.api.baseUrl,
      rootDir: null,
      logPath: null,
      lastError: null,
    };
  }

  get port(): number {
    return vscode.workspace.getConfiguration("taskBridge").get<number>("port", 8765);
  }

  get api(): BackendApiClient {
    return new BackendApiClient(this.port);
  }

  getSnapshot(): BackendSnapshot {
    return { ...this.snapshot, port: this.port, baseUrl: this.api.baseUrl };
  }

  async refresh(): Promise<BackendSnapshot> {
    const healthy = await this.api.isHealthy();
    if (healthy) {
      this.snapshot = {
        ...this.snapshot,
        state: "running",
        source: this.proc ? "managed" : "external",
        pid: this.proc?.pid ?? null,
        port: this.port,
        baseUrl: this.api.baseUrl,
      };
      return this.getSnapshot();
    }

    if (this.snapshot.state === "starting" || this.snapshot.state === "stopping") {
      return this.getSnapshot();
    }

    this.snapshot = {
      ...this.snapshot,
      state: this.proc ? "error" : "stopped",
      source: this.proc ? "managed" : "none",
      pid: this.proc?.pid ?? null,
      port: this.port,
      baseUrl: this.api.baseUrl,
    };
    return this.getSnapshot();
  }

  async start(): Promise<BackendSnapshot> {
    if (this.proc) {
      return this.refresh();
    }

    if (await this.api.isHealthy()) {
      this.snapshot = {
        ...this.snapshot,
        state: "running",
        source: "external",
        pid: null,
        port: this.port,
        baseUrl: this.api.baseUrl,
        lastError: null,
      };
      return this.getSnapshot();
    }

    const paths = this.resolvePaths();
    const pythonCommand = this.detectPython();
    this.snapshot = {
      ...this.snapshot,
      state: "starting",
      source: "managed",
      pid: null,
      pythonCommand,
      rootDir: paths.rootDir,
      logPath: paths.logFile,
      port: this.port,
      baseUrl: this.api.baseUrl,
      lastError: null,
    };

    fs.mkdirSync(path.dirname(paths.logFile), { recursive: true });
    this.appendLogLine(`[Task Bridge] Starting backend from ${paths.rootDir}`);
    this.appendLogLine(`[Task Bridge] Python command: ${pythonCommand}`);

    if (vscode.workspace.getConfiguration("taskBridge").get<boolean>("autoInstallDependencies", true)) {
      this.ensureDependencies(pythonCommand, paths);
    }

    this.proc = spawn(pythonCommand, [paths.serverScript], {
      cwd: paths.rootDir,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: "1",
      },
      stdio: "pipe",
    });

    this.proc.stdout.on("data", (chunk) => {
      this.appendLog(chunk.toString());
    });

    this.proc.stderr.on("data", (chunk) => {
      this.appendLog(chunk.toString());
    });

    this.proc.on("exit", (code, signal) => {
      this.appendLogLine(`[Task Bridge] Backend exited (code=${code}, signal=${signal ?? "none"})`);
      this.proc = null;
      this.snapshot = {
        ...this.snapshot,
        state: "stopped",
        source: "none",
        pid: null,
      };
    });

    try {
      await this.waitForHealthy();
      this.snapshot = {
        ...this.snapshot,
        state: "running",
        source: "managed",
        pid: this.proc.pid ?? null,
        lastError: null,
      };
    } catch (error) {
      this.snapshot = {
        ...this.snapshot,
        state: "error",
        lastError: error instanceof Error ? error.message : String(error),
      };
      throw error;
    }

    return this.getSnapshot();
  }

  async stop(): Promise<BackendSnapshot> {
    if (!this.proc) {
      if (await this.api.isHealthy()) {
        this.snapshot = {
          ...this.snapshot,
          state: "running",
          source: "external",
          pid: null,
          lastError: "Backend is running externally and cannot be stopped by the extension.",
        };
        return this.getSnapshot();
      }
      this.snapshot = {
        ...this.snapshot,
        state: "stopped",
        source: "none",
        pid: null,
      };
      return this.getSnapshot();
    }

    this.snapshot = {
      ...this.snapshot,
      state: "stopping",
      source: "managed",
    };

    const proc = this.proc;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolve();
      }, 5000);

      proc.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });

      try {
        proc.kill();
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });

    this.proc = null;
    this.snapshot = {
      ...this.snapshot,
      state: "stopped",
      source: "none",
      pid: null,
      lastError: null,
    };
    return this.getSnapshot();
  }

  async restart(): Promise<BackendSnapshot> {
    await this.stop();
    return this.start();
  }

  getActivationPromptPath(): string | null {
    return this.resolvePaths().activationPromptFile;
  }

  getLogPath(): string | null {
    return this.resolvePaths().logFile;
  }

  getRecentLogLines(limit = 100): string[] {
    const logPath = this.getLogPath();
    if (!logPath || !fs.existsSync(logPath)) return [];

    const text = fs.readFileSync(logPath, "utf-8");
    return text
      .split(/\r?\n/g)
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .slice(-limit);
  }

  dispose(): void {
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }

  private resolvePaths(): BackendPaths {
    const bundledRoot = path.join(this.context.extensionPath, "runtime", "bridge-backend");
    const devRoot = path.resolve(this.context.extensionPath, "..");
    const rootDir = fs.existsSync(path.join(bundledRoot, "server.py")) ? bundledRoot : devRoot;

    return {
      rootDir,
      serverScript: path.join(rootDir, "server.py"),
      requirementsFile: fs.existsSync(path.join(rootDir, "requirements.txt"))
        ? path.join(rootDir, "requirements.txt")
        : null,
      activationPromptFile: fs.existsSync(path.join(rootDir, "ACTIVATION_PROMPT.md"))
        ? path.join(rootDir, "ACTIVATION_PROMPT.md")
        : null,
      logFile: path.join(rootDir, "logs", "backend.log"),
    };
  }

  private detectPython(): string {
    const configured = vscode.workspace.getConfiguration("taskBridge").get<string>("pythonCommand", "").trim();
    const candidates = configured
      ? [configured]
      : process.platform === "win32"
        ? ["python", "python3", "py"]
        : ["python3", "python"];

    for (const candidate of candidates) {
      try {
        execFileSync(candidate, ["--version"], {
          encoding: "utf-8",
          timeout: 5000,
          stdio: "pipe",
        });
        return candidate;
      } catch {
        // try next candidate
      }
    }

    throw new Error("Python 3.10+ was not found on PATH.");
  }

  private ensureDependencies(pythonCommand: string, paths: BackendPaths): void {
    if (this.ensuredDeps || !paths.requirementsFile) return;

    this.appendLogLine("[Task Bridge] Installing Python dependencies...");
    try {
      execFileSync(pythonCommand, ["-m", "pip", "install", "-r", paths.requirementsFile], {
        cwd: paths.rootDir,
        encoding: "utf-8",
        timeout: 180000,
        stdio: "pipe",
      });
      this.appendLogLine("[Task Bridge] Python dependencies ready.");
      this.ensuredDeps = true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.appendLogLine(`[Task Bridge] pip install warning: ${message}`);
    }
  }

  private async waitForHealthy(): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < 15000) {
      if (await this.api.isHealthy()) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("Backend did not become healthy within 15 seconds.");
  }

  private appendLog(text: string): void {
    this.output.append(text);
    const logPath = this.snapshot.logPath ?? this.resolvePaths().logFile;
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, text, "utf-8");
  }

  private appendLogLine(text: string): void {
    this.appendLog(text.endsWith("\n") ? text : `${text}\n`);
  }
}
