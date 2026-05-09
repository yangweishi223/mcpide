import fs from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import type { McpSnapshot } from "../panel/types";

type CursorMcpApi = {
  registerServer?: (...args: unknown[]) => Promise<void> | void;
  unregisterServer?: (...args: unknown[]) => Promise<void> | void;
  removeServer?: (...args: unknown[]) => Promise<void> | void;
};

type CursorNamespace = {
  mcp?: CursorMcpApi;
};

type CursorVscode = typeof vscode & {
  cursor?: CursorNamespace;
};

export class CursorMcpRegistrar {
  private snapshot: McpSnapshot;

  constructor(private readonly output: vscode.OutputChannel) {
    this.snapshot = {
      state: "unknown",
      mode: "unknown",
      serverName: this.serverName,
      url: this.serverUrl,
      lastRegisteredAt: null,
      lastError: null,
    };
  }

  get serverName(): string {
    return vscode.workspace.getConfiguration("taskBridge").get<string>("mcpServerName", "task-bridge");
  }

  get port(): number {
    return vscode.workspace.getConfiguration("taskBridge").get<number>("port", 8765);
  }

  get serverUrl(): string {
    return `http://127.0.0.1:${this.port}/mcp/sse`;
  }

  getSnapshot(): McpSnapshot {
    return {
      ...this.snapshot,
      serverName: this.serverName,
      url: this.serverUrl,
    };
  }

  async register(): Promise<McpSnapshot> {
    const cursorApi = (vscode as CursorVscode).cursor?.mcp;

    if (cursorApi?.registerServer) {
      try {
        await this.tryRegisterViaCursorApi(cursorApi);
        this.snapshot = {
          state: "registered",
          mode: "cursor-api",
          serverName: this.serverName,
          url: this.serverUrl,
          lastRegisteredAt: new Date().toISOString(),
          lastError: null,
        };
        return this.getSnapshot();
      } catch (error) {
        this.output.appendLine(`[Task Bridge] Cursor MCP API registration failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const workspaceFile = await this.writeWorkspaceMcpConfig(true);
    if (workspaceFile) {
      this.snapshot = {
        state: "registered",
        mode: "workspace-file",
        serverName: this.serverName,
        url: this.serverUrl,
        lastRegisteredAt: new Date().toISOString(),
        lastError: null,
      };
      return this.getSnapshot();
    }

    this.snapshot = {
      state: "unsupported",
      mode: "none",
      serverName: this.serverName,
      url: this.serverUrl,
      lastRegisteredAt: null,
      lastError: "Cursor MCP registration API is unavailable and there is no workspace folder to write .cursor/mcp.json.",
    };
    return this.getSnapshot();
  }

  async unregister(): Promise<McpSnapshot> {
    const cursorApi = (vscode as CursorVscode).cursor?.mcp;

    if (cursorApi?.unregisterServer || cursorApi?.removeServer) {
      try {
        await this.tryUnregisterViaCursorApi(cursorApi);
        this.snapshot = {
          state: "unregistered",
          mode: "cursor-api",
          serverName: this.serverName,
          url: this.serverUrl,
          lastRegisteredAt: this.snapshot.lastRegisteredAt,
          lastError: null,
        };
        return this.getSnapshot();
      } catch (error) {
        this.output.appendLine(`[Task Bridge] Cursor MCP API unregistration failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const workspaceFile = await this.writeWorkspaceMcpConfig(false);
    if (workspaceFile) {
      this.snapshot = {
        state: "unregistered",
        mode: "workspace-file",
        serverName: this.serverName,
        url: this.serverUrl,
        lastRegisteredAt: this.snapshot.lastRegisteredAt,
        lastError: null,
      };
      return this.getSnapshot();
    }

    this.snapshot = {
      state: "unsupported",
      mode: "none",
      serverName: this.serverName,
      url: this.serverUrl,
      lastRegisteredAt: this.snapshot.lastRegisteredAt,
      lastError: "Unable to remove MCP registration automatically.",
    };
    return this.getSnapshot();
  }

  private async tryRegisterViaCursorApi(api: CursorMcpApi): Promise<void> {
    try {
      await Promise.resolve(api.registerServer?.({
        name: this.serverName,
        type: "sse",
        url: this.serverUrl,
      }));
      return;
    } catch {
      await Promise.resolve(api.registerServer?.(this.serverName, {
        type: "sse",
        url: this.serverUrl,
      }));
    }
  }

  private async tryUnregisterViaCursorApi(api: CursorMcpApi): Promise<void> {
    if (api.unregisterServer) {
      try {
        await Promise.resolve(api.unregisterServer(this.serverName));
        return;
      } catch {
        await Promise.resolve(api.unregisterServer({ name: this.serverName }));
        return;
      }
    }

    await Promise.resolve(api.removeServer?.(this.serverName));
  }

  private async writeWorkspaceMcpConfig(shouldRegister: boolean): Promise<boolean> {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) return false;

    const cursorDir = path.join(workspaceFolder.uri.fsPath, ".cursor");
    const mcpJson = path.join(cursorDir, "mcp.json");

    fs.mkdirSync(cursorDir, { recursive: true });

    let current: { mcpServers?: Record<string, unknown> } = {};
    if (fs.existsSync(mcpJson)) {
      try {
        current = JSON.parse(fs.readFileSync(mcpJson, "utf-8")) as { mcpServers?: Record<string, unknown> };
      } catch {
        current = {};
      }
    }

    const mcpServers = { ...(current.mcpServers ?? {}) };
    if (shouldRegister) {
      mcpServers[this.serverName] = { url: this.serverUrl };
    } else {
      delete mcpServers[this.serverName];
    }

    fs.writeFileSync(
      mcpJson,
      JSON.stringify({ ...current, mcpServers }, null, 2),
      "utf-8",
    );

    return true;
  }
}
