/**

 * PythonRunner — Manages the Python backend lifecycle

 * ====================================================

 * - Detects Python installation (python3, python, py)

 * - Installs pip dependencies if needed

 * - Spawns `python server.py` as a child process

 * - Monitors health and auto-restarts on crash

 * - Gracefully shuts down on app exit

 */



import { spawn, ChildProcess, execSync } from "node:child_process";

import path from "node:path";

import http from "node:http";

import fs from "node:fs";



export interface PythonRunnerOptions {

  projectRoot: string;

  port: number;

  healthCheckInterval?: number; // ms, default 10000

  maxRestarts?: number;         // default 3

}



export class PythonRunner {

  private proc: ChildProcess | null = null;

  private projectRoot: string;

  private port: number;

  private pythonCmd: string | null = null;

  private healthTimer: ReturnType<typeof setInterval> | null = null;

  private restartCount = 0;

  private maxRestarts: number;

  private healthCheckInterval: number;

  private stopping = false;

  private logStream: fs.WriteStream | null = null;

  private static readonly MAX_LOG_SIZE = 5 * 1024 * 1024; // 5 MB



  constructor(opts: PythonRunnerOptions) {

    this.projectRoot = opts.projectRoot;

    this.port = opts.port;

    this.maxRestarts = opts.maxRestarts ?? 3;

    this.healthCheckInterval = opts.healthCheckInterval ?? 10000;

    this.initLogStream();
  }

  /** Initialize or rotate the Electron-side log file */
  private initLogStream(): void {
    const logDir = path.join(this.projectRoot, "logs");
    try { fs.mkdirSync(logDir, { recursive: true }); } catch { /* ignore */ }
    const logPath = path.join(logDir, "electron.log");
    // Rotate if over size limit
    try {
      if (fs.existsSync(logPath)) {
        const stat = fs.statSync(logPath);
        if (stat.size > PythonRunner.MAX_LOG_SIZE) {
          const bakPath = path.join(logDir, "electron.log.1");
          if (fs.existsSync(bakPath)) { fs.unlinkSync(bakPath); }
          fs.renameSync(logPath, bakPath);
        }
      }
    } catch { /* best-effort rotation */ }
    this.logStream = fs.createWriteStream(logPath, { flags: "a", encoding: "utf-8" });
  }

  /** Write a line to the log file */
  private writeLog(prefix: string, data: string): void {
    const ts = new Date().toISOString();
    this.logStream?.write(`${ts} ${prefix} ${data}`);
    if (!data.endsWith("\n")) { this.logStream?.write("\n"); }
  }

  /** Detect available Python command */

  private detectPython(): string {

    const candidates = process.platform === "win32"

      ? ["python", "python3", "py"]

      : ["python3", "python"];



    for (const cmd of candidates) {

      try {

        const version = execSync(`${cmd} --version`, {

          encoding: "utf-8",

          timeout: 5000,

          stdio: ["pipe", "pipe", "pipe"],

        }).trim();

        console.log(`[PythonRunner] Found: ${cmd} → ${version}`);

        return cmd;

      } catch {

        // not found, try next

      }

    }

    throw new Error(

      "Python not found. Please install Python 3.10+ and ensure it is on PATH."

    );

  }



  /** Install pip dependencies */

  private installDeps(): void {

    const reqFile = path.join(this.projectRoot, "requirements.txt");

    console.log("[PythonRunner] Installing dependencies...");

    try {

      execSync(`${this.pythonCmd} -m pip install -r "${reqFile}" --quiet`, {

        cwd: this.projectRoot,

        encoding: "utf-8",

        timeout: 120000,

        stdio: ["pipe", "pipe", "pipe"],

      });

      console.log("[PythonRunner] Dependencies installed.");

    } catch (err) {

      console.warn("[PythonRunner] pip install warning:", (err as Error).message);

      // Continue — deps might already be installed

    }

  }



  /** Start the Python server */

  async start(): Promise<void> {

    if (this.proc) {

      console.log("[PythonRunner] Already running, skipping start.");

      return;

    }

    this.stopping = false;



    // Detect Python

    if (!this.pythonCmd) {

      this.pythonCmd = this.detectPython();

    }



    // Install deps (best-effort)

    this.installDeps();



    // Spawn server.py

    const serverScript = path.join(this.projectRoot, "server.py");

    console.log(`[PythonRunner] Starting: ${this.pythonCmd} ${serverScript}`);



    this.proc = spawn(this.pythonCmd, [serverScript], {

      cwd: this.projectRoot,

      stdio: ["ignore", "pipe", "pipe"],

      env: { ...process.env },

    });



    // Forward stdout/stderr to console and log file

    this.proc.stdout?.on("data", (data: Buffer) => {

      const text = data.toString();

      process.stdout.write(`[Python] ${text}`);

      this.writeLog("[Python:stdout]", text);

    });

    this.proc.stderr?.on("data", (data: Buffer) => {

      const text = data.toString();

      process.stderr.write(`[Python] ${text}`);

      this.writeLog("[Python:stderr]", text);

    });



    // Handle exit

    this.proc.on("exit", (code, signal) => {

      console.log(`[PythonRunner] Process exited: code=${code}, signal=${signal}`);

      this.proc = null;



      if (!this.stopping && this.restartCount < this.maxRestarts) {

        this.restartCount++;

        console.log(`[PythonRunner] Auto-restart ${this.restartCount}/${this.maxRestarts}...`);

        setTimeout(() => this.start(), 2000);

      }

    });



    // Wait for server to be ready

    await this.waitForReady(15000);



    // Start health check

    this.startHealthCheck();

  }



  /** Wait for the server to respond to /health */

  private waitForReady(timeoutMs: number): Promise<void> {

    return new Promise((resolve, reject) => {

      const start = Date.now();



      const check = () => {

        if (Date.now() - start > timeoutMs) {

          reject(new Error(`Server did not start within ${timeoutMs}ms`));

          return;

        }



        const req = http.get(`http://127.0.0.1:${this.port}/health`, (res) => {

          if (res.statusCode === 200) {

            console.log("[PythonRunner] Server is ready!");

            resolve();

          } else {

            setTimeout(check, 500);

          }

        });



        req.on("error", () => {

          setTimeout(check, 500);

        });



        req.end();

      };



      // Start checking after a small delay

      setTimeout(check, 1000);

    });

  }



  /** Periodic health check */

  private startHealthCheck(): void {

    this.stopHealthCheck();

    this.healthTimer = setInterval(() => {

      if (!this.proc) return;



      const req = http.get(`http://127.0.0.1:${this.port}/health`, (res) => {

        if (res.statusCode !== 200) {

          console.warn("[PythonRunner] Health check: non-200 response");

        }

      });



      req.on("error", (err) => {

        console.warn("[PythonRunner] Health check failed:", err.message);

      });



      req.setTimeout(5000, () => {

        req.destroy();

        console.warn("[PythonRunner] Health check timeout");

      });

    }, this.healthCheckInterval);

  }



  private stopHealthCheck(): void {

    if (this.healthTimer) {

      clearInterval(this.healthTimer);

      this.healthTimer = null;

    }

  }



  /** Stop the Python server */

  async stop(): Promise<void> {

    this.stopping = true;

    this.stopHealthCheck();



    if (!this.proc) return;



    return new Promise((resolve) => {

      const timer = setTimeout(() => {

        console.log("[PythonRunner] Force killing...");

        this.proc?.kill("SIGKILL");

        this.proc = null;

        resolve();

      }, 5000);



      this.proc!.on("exit", () => {

        clearTimeout(timer);

        this.proc = null;

        resolve();

      });



      // Graceful shutdown

      if (process.platform === "win32") {

        this.proc!.kill(); // SIGTERM equivalent on Windows

      } else {

        this.proc!.kill("SIGTERM");

      }

    });

  }



  /** Check if the process is running */

  isRunning(): boolean {

    return this.proc !== null && !this.proc.killed;

  }



  /** Get the process PID */

  getPid(): number | null {

    return this.proc?.pid ?? null;

  }

}

