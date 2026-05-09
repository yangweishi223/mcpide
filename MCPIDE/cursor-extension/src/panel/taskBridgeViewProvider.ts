import fs from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import type {
  BackendState,
  HostMessage,
  McpState,
  PanelState,
  WebviewCommand,
} from "./types";

function getNonce(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function encodeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

type BundleCommandName =
  | "start"
  | "stop"
  | "restart"
  | "refresh"
  | "copy_activation_word"
  | "open_log";

interface BundleAssets {
  scriptUri: vscode.Uri;
  styleUris: vscode.Uri[];
}

interface ProviderExtras {
  activationPrompt: string;
  logLines: string[];
}

interface BundleHealthPayload {
  backend_status: "running" | "stopped" | "starting" | "error";
  mcp_status: "registered" | "unregistered" | "unknown";
  port: number;
  executor: string;
  queue_depth: number;
  pending_tasks: number;
  completed_results: number;
  heartbeat_count: number;
  tasks_processed: number;
  session_alive: boolean;
  session_started_at: string;
  last_heartbeat_at: string | null;
  workspace_path: string | null;
  ws_clients: number;
  last_error?: string;
}

interface BundleTaskListPayload {
  tasks: Array<{
    task_id: string;
    status: "queued" | "assigned" | "completed" | "stalled" | "cancelled";
    content: string;
    created_at: string;
    completed_at?: string;
  }>;
}

function mapBackendStatus(state: BackendState): BundleHealthPayload["backend_status"] {
  switch (state) {
    case "running":
      return "running";
    case "starting":
    case "stopping":
      return "starting";
    case "error":
      return "error";
    default:
      return "stopped";
  }
}

function mapMcpStatus(state: McpState): BundleHealthPayload["mcp_status"] {
  switch (state) {
    case "registered":
      return "registered";
    case "unregistered":
      return "unregistered";
    default:
      return "unknown";
  }
}

function mapTaskStatus(status: string): BundleTaskListPayload["tasks"][number]["status"] {
  switch (status) {
    case "assigned":
    case "completed":
    case "stalled":
    case "cancelled":
      return status;
    default:
      return "queued";
  }
}

function toBundleHealth(state: PanelState): BundleHealthPayload {
  return {
    backend_status: mapBackendStatus(state.backend.state),
    mcp_status: mapMcpStatus(state.mcp.state),
    port: state.backend.port,
    executor: state.host === "cursor" ? "Cursor" : "VS Code",
    queue_depth: state.health?.queueDepth ?? 0,
    pending_tasks: state.health?.pendingTasks ?? 0,
    completed_results: state.health?.completedResults ?? 0,
    heartbeat_count: state.health?.heartbeatCount ?? 0,
    tasks_processed: state.health?.tasksProcessed ?? 0,
    session_alive: state.health?.sessionAlive ?? false,
    session_started_at: state.health?.serverStartedAt ?? "",
    last_heartbeat_at: state.health?.lastHeartbeatAt ?? null,
    workspace_path: state.health?.workspacePath ?? null,
    ws_clients: state.health?.wsClients ?? 0,
    last_error: state.lastError ?? undefined,
  };
}

function toBundleTaskList(state: PanelState): BundleTaskListPayload {
  return {
    tasks: state.recentTasks.map((task) => ({
      task_id: task.taskId,
      status: mapTaskStatus(task.status),
      content: task.preview,
      created_at: task.createdAt ?? "",
      ...(task.completedAt ? { completed_at: task.completedAt } : {}),
    })),
  };
}

function coreBundleMessages(state: PanelState, extras: ProviderExtras): HostMessage[] {
  return [
    { type: "health", payload: toBundleHealth(state) } as unknown as HostMessage,
    { type: "task_list", payload: toBundleTaskList(state) } as unknown as HostMessage,
    { type: "log_lines", payload: extras.logLines } as unknown as HostMessage,
    { type: "activation_word", payload: { word: extras.activationPrompt } } as unknown as HostMessage,
  ];
}

function bootstrapBundleMessages(state: PanelState, extras: ProviderExtras): HostMessage[] {
  const messages = [...coreBundleMessages(state, extras)];
  if (state.lastError) {
    messages.push({
      type: "error",
      payload: { message: state.lastError },
    } as unknown as HostMessage);
  }
  return messages;
}

function resolveCommand(message: unknown): WebviewCommand | null {
  const raw = message as { type?: string; command?: string } | null;
  if (!raw || typeof raw.type !== "string") return null;

  if (raw.type === "taskBridge/command" && typeof raw.command === "string") {
    switch (raw.command) {
      case "startBackend":
      case "stopBackend":
      case "restartBackend":
      case "refresh":
      case "registerMcp":
      case "unregisterMcp":
      case "copyActivationPrompt":
      case "openBackendLog":
        return raw.command;
      default:
        return null;
    }
  }

  if (raw.type !== "command" || typeof raw.command !== "string") return null;

  const bundleCommand = raw.command as BundleCommandName;
  switch (bundleCommand) {
    case "start":
      return "startBackend";
    case "stop":
      return "stopBackend";
    case "restart":
      return "restartBackend";
    case "refresh":
      return "refresh";
    case "copy_activation_word":
      return "copyActivationPrompt";
    case "open_log":
      return "openBackendLog";
    default:
      return null;
  }
}

export class TaskBridgeViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly viewType = "taskBridge.control";

  private view: vscode.WebviewView | null = null;
  private state: PanelState;
  private extras: ProviderExtras = {
    activationPrompt: "",
    logLines: [],
  };
  private bundledMode = false;
  private lastForwardedError: string | null = null;

  constructor(
    private readonly extensionUri: vscode.Uri,
    initialState: PanelState,
    private readonly onCommand: (command: WebviewCommand) => void,
  ) {
    this.state = initialState;
  }

  resolveWebviewView(view: vscode.WebviewView): void | Thenable<void> {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, "media"),
        vscode.Uri.joinPath(this.extensionUri, "webview-dist"),
      ],
    };
    this.bundledMode = this.hasBundle();
    view.webview.html = this.renderHtml(view.webview);
    view.webview.onDidReceiveMessage((message: unknown) => {
      const command = resolveCommand(message);
      if (command) {
        this.onCommand(command);
      }
    });

    if (this.bundledMode) {
      setTimeout(() => this.flushBundledState(), 100);
      setTimeout(() => this.flushBundledState(), 400);
    }
  }

  setState(state: PanelState, extras?: Partial<ProviderExtras>): void {
    this.state = state;
    this.extras = {
      ...this.extras,
      ...extras,
    };

    if (this.bundledMode) {
      this.flushBundledState();
      return;
    }

    this.postMessage({
      type: "taskBridge/state",
      payload: state,
    });
  }

  showToast(level: "info" | "warning" | "error", message: string): void {
    if (this.bundledMode) {
      if (level !== "info") {
        this.postRawMessage({
          type: "error",
          payload: { message },
        });
      }
      return;
    }

    this.postMessage({
      type: "taskBridge/toast",
      level,
      message,
    });
  }

  dispose(): void {
    this.view = null;
  }

  private postMessage(message: HostMessage): void {
    this.view?.webview.postMessage(message);
  }

  private postRawMessage(message: unknown): void {
    this.view?.webview.postMessage(message);
  }

  private renderHtml(webview: vscode.Webview): string {
    const bundleAssets = this.resolveBundleAssets(webview);
    if (bundleAssets) {
      return this.renderBundledHtml(webview, bundleAssets);
    }

    return this.renderFallbackHtml(webview);
  }

  private hasBundle(): boolean {
    return fs.existsSync(path.join(this.extensionUri.fsPath, "webview-dist", "index.html"));
  }

  private resolveBundleAssets(webview: vscode.Webview): BundleAssets | null {
    const indexHtmlPath = path.join(this.extensionUri.fsPath, "webview-dist", "index.html");
    if (!fs.existsSync(indexHtmlPath)) return null;

    const html = fs.readFileSync(indexHtmlPath, "utf-8");
    const scriptMatch = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/i);
    if (!scriptMatch?.[1]) return null;

    const styles = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/gi)];
    const toAssetUri = (assetPath: string) =>
      webview.asWebviewUri(
        vscode.Uri.joinPath(
          this.extensionUri,
          "webview-dist",
          assetPath.replace(/^\.?\//, ""),
        ),
      );

    return {
      scriptUri: toAssetUri(scriptMatch[1]),
      styleUris: styles.map((match) => toAssetUri(match[1])),
    };
  }

  private renderBundledHtml(webview: vscode.Webview, bundleAssets: BundleAssets): string {
    const nonce = getNonce();
    const styleTags = bundleAssets.styleUris
      .map((styleUri) => `<link rel="stylesheet" href="${styleUri}" />`)
      .join("\n    ");
    const bootstrapMessages = encodeJson(bootstrapBundleMessages(this.state, this.extras));

    return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src 'nonce-${nonce}' ${webview.cspSource};" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${styleTags}
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      window.vscode = vscode;
      const bootstrapMessages = ${bootstrapMessages};
      const dispatchBootstrap = () => {
        for (const message of bootstrapMessages) {
          window.dispatchEvent(new MessageEvent("message", { data: message }));
        }
      };
      window.addEventListener("load", () => {
        dispatchBootstrap();
        setTimeout(dispatchBootstrap, 50);
        setTimeout(dispatchBootstrap, 250);
      });
    </script>
  </head>
  <body>
    <div id="root"></div>
    <script nonce="${nonce}" type="module" src="${bundleAssets.scriptUri}"></script>
  </body>
</html>`;
  }

  private renderFallbackHtml(webview: vscode.Webview): string {
    const nonce = getNonce();
    return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      :root {
        color-scheme: light dark;
        --border: color-mix(in srgb, currentColor 12%, transparent);
        --muted: color-mix(in srgb, currentColor 60%, transparent);
        --success: #2ea043;
        --warning: #d29922;
        --error: #f85149;
      }
      body {
        font-family: var(--vscode-font-family);
        padding: 12px;
        margin: 0;
      }
      .toolbar, .stats, .taskList {
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 10px;
        margin-bottom: 12px;
      }
      .toolbar h2, .stats h3, .taskList h3 {
        margin: 0 0 8px;
        font-size: 13px;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .buttons {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-top: 10px;
      }
      button {
        border: 1px solid var(--border);
        background: var(--vscode-button-secondaryBackground);
        color: var(--vscode-button-secondaryForeground);
        border-radius: 8px;
        padding: 8px 10px;
        cursor: pointer;
      }
      button:hover {
        background: var(--vscode-button-secondaryHoverBackground);
      }
      .label {
        color: var(--muted);
        font-size: 11px;
      }
      .value {
        font-size: 13px;
        font-weight: 600;
      }
      .success { color: var(--success); }
      .warning { color: var(--warning); }
      .error { color: var(--error); }
      .task {
        border-top: 1px solid var(--border);
        padding: 8px 0;
      }
      .task:first-child {
        border-top: 0;
        padding-top: 0;
      }
      .taskId {
        font-weight: 600;
        margin-right: 6px;
      }
      .preview {
        font-size: 12px;
        color: var(--muted);
        margin-top: 4px;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .empty {
        color: var(--muted);
        font-size: 12px;
      }
      .toast {
        margin-bottom: 12px;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid var(--border);
        display: none;
      }
    </style>
  </head>
      <body>
    <div id="toast" class="toast"></div>
    <div id="app"></div>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      let state = ${encodeJson(this.state)};
      let toastTimer = null;

      function send(command) {
        vscode.postMessage({ type: "taskBridge/command", command });
      }

      function toneClass(kind) {
        if (kind === "running" || kind === "registered") return "success";
        if (kind === "starting" || kind === "stopping" || kind === "unknown") return "warning";
        if (kind === "error" || kind === "unsupported") return "error";
        return "";
      }

      function showToast(level, message) {
        const toast = document.getElementById("toast");
        toast.style.display = "block";
        toast.className = "toast " + toneClass(level);
        toast.textContent = message;
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toast.style.display = "none";
        }, 3500);
      }

      function renderTask(task) {
        return '<div class="task">'
          + '<div><span class="taskId">#' + task.taskId + '</span><span class="' + toneClass(task.status) + '">' + task.status + '</span></div>'
          + '<div class="label">' + (task.completedAt || task.createdAt || '') + '</div>'
          + '<div class="preview">' + (task.preview || '') + '</div>'
          + '</div>';
      }

      function render() {
        const health = state.health;
        const app = document.getElementById("app");
        app.innerHTML = ''
          + '<div class="toolbar">'
          + '  <h2>Task Bridge</h2>'
          + '  <div class="grid">'
          + '    <div><div class="label">Backend</div><div class="value ' + toneClass(state.backend.state) + '">' + state.backend.state + '</div></div>'
          + '    <div><div class="label">MCP</div><div class="value ' + toneClass(state.mcp.state) + '">' + state.mcp.state + '</div></div>'
          + '    <div><div class="label">Port</div><div class="value">' + state.backend.port + '</div></div>'
          + '    <div><div class="label">Host</div><div class="value">' + state.host + '</div></div>'
          + '  </div>'
          + '  <div class="buttons">'
          + '    <button data-command="startBackend">启动</button>'
          + '    <button data-command="stopBackend">停止</button>'
          + '    <button data-command="restartBackend">重启</button>'
          + '    <button data-command="refresh">刷新</button>'
          + '    <button data-command="registerMcp">注册 MCP</button>'
          + '    <button data-command="unregisterMcp">移除 MCP</button>'
          + '    <button data-command="copyActivationPrompt">复制激活词</button>'
          + '    <button data-command="openBackendLog">打开日志</button>'
          + '  </div>'
          + '</div>'
          + '<div class="stats">'
          + '  <h3>状态</h3>'
          + '  <div class="grid">'
          + '    <div><div class="label">队列</div><div class="value">' + (health ? health.queueDepth : '-') + '</div></div>'
          + '    <div><div class="label">Pending</div><div class="value">' + (health ? health.pendingTasks : '-') + '</div></div>'
          + '    <div><div class="label">Completed</div><div class="value">' + (health ? health.completedResults : '-') + '</div></div>'
          + '    <div><div class="label">Heartbeat</div><div class="value">' + (health ? health.heartbeatCount : '-') + '</div></div>'
          + '    <div><div class="label">Processed</div><div class="value">' + (health ? health.tasksProcessed : '-') + '</div></div>'
          + '    <div><div class="label">Session</div><div class="value ' + toneClass(health && health.sessionAlive ? "running" : "stopped") + '">' + (health ? (health.sessionAlive ? 'alive' : 'offline') : '-') + '</div></div>'
          + '  </div>'
          + (state.lastError ? '<div class="error" style="margin-top:10px;">' + state.lastError + '</div>' : '')
          + '</div>'
          + '<div class="taskList">'
          + '  <h3>最近任务</h3>'
          + (state.recentTasks.length ? state.recentTasks.map(renderTask).join('') : '<div class="empty">暂无任务</div>')
          + '</div>';

        for (const button of app.querySelectorAll('button[data-command]')) {
          button.addEventListener('click', () => send(button.getAttribute('data-command')));
        }
      }

      window.addEventListener('message', (event) => {
        const message = event.data;
        if (message.type === 'taskBridge/state') {
          state = message.payload;
          render();
        }
        if (message.type === 'taskBridge/toast') {
          showToast(message.level, message.message);
        }
      });

      render();
    </script>
  </body>
</html>`;
  }

  private flushBundledState(): void {
    for (const message of coreBundleMessages(this.state, this.extras)) {
      this.postRawMessage(message);
    }

    if (this.state.lastError && this.state.lastError !== this.lastForwardedError) {
      this.postRawMessage({
        type: "error",
        payload: { message: this.state.lastError },
      });
      this.lastForwardedError = this.state.lastError;
    }

    if (!this.state.lastError) {
      this.lastForwardedError = null;
    }
  }
}
