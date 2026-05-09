import fs from "node:fs";
import * as vscode from "vscode";
import { BackendManager } from "./backend/backendManager";
import { BackendApiClient } from "./backend/apiClient";
import { CursorMcpRegistrar } from "./mcp/cursorMcpRegistrar";
import { TaskBridgeViewProvider } from "./panel/taskBridgeViewProvider";
import type {
  HealthSnapshot,
  PanelState,
  TaskSummary,
  WebviewCommand,
} from "./panel/types";

function mapHealth(raw: Awaited<ReturnType<BackendApiClient["health"]>>): HealthSnapshot {
  return {
    status: raw.status,
    queueDepth: raw.queue_depth,
    pendingTasks: raw.pending_tasks,
    completedResults: raw.completed_results,
    sessionAlive: raw.session_alive,
    lastHeartbeatAt: raw.last_heartbeat_at,
    heartbeatCount: raw.heartbeat_count,
    tasksProcessed: raw.tasks_processed,
    serverStartedAt: raw.server_started_at,
    workspacePath: raw.workspace_path,
    wsClients: raw.ws_clients,
  };
}

function normalizeTaskStatus(
  task: Awaited<ReturnType<BackendApiClient["listTasks"]>>["pending"][number],
  kind: "pending" | "completed",
): "queued" | "assigned" | "completed" | "stalled" | "cancelled" {
  switch (task.status) {
    case "assigned":
    case "completed":
    case "stalled":
    case "cancelled":
      return task.status;
    case "queued":
      return "queued";
    default:
      if (kind === "completed" || task.completed_at || task.result) return "completed";
      if (task.assigned_at) return "assigned";
      return "queued";
  }
}

function summarizeTasks(tasks: Awaited<ReturnType<BackendApiClient["listTasks"]>>): TaskSummary[] {
  const pending = tasks.pending.map((task) => ({
    taskId: task.task_id,
    status: normalizeTaskStatus(task, "pending"),
    preview: (task.original_input ?? task.original_content ?? task.content ?? "").slice(0, 240),
    createdAt: task.created_at ?? null,
    completedAt: null,
  }));
  const completed = tasks.completed.map((task) => ({
    taskId: task.task_id,
    status: normalizeTaskStatus(task, "completed"),
    preview: (task.original_input ?? task.original_content ?? task.content ?? task.result ?? "").slice(0, 240),
    createdAt: task.created_at ?? null,
    completedAt: task.completed_at ?? null,
  }));

  return [...pending, ...completed]
    .sort((a, b) => (b.completedAt ?? b.createdAt ?? "").localeCompare(a.completedAt ?? a.createdAt ?? ""))
    .slice(0, 12);
}

function extractActivationPrompt(markdown: string): string {
  const explicitTextBlock = markdown.match(/```text\s*([\s\S]*?)```/i);
  if (explicitTextBlock?.[1]) {
    return explicitTextBlock[1].trim();
  }

  const firstCodeBlock = markdown.match(/```(?:\w+)?\s*([\s\S]*?)```/);
  if (firstCodeBlock?.[1]) {
    return firstCodeBlock[1].trim();
  }

  return markdown.trim();
}

function readActivationPrompt(promptPath: string | null): string {
  if (!promptPath || !fs.existsSync(promptPath)) return "";
  return extractActivationPrompt(fs.readFileSync(promptPath, "utf-8"));
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel("Task Bridge");
  const backendManager = new BackendManager(context, output);
  const mcpRegistrar = new CursorMcpRegistrar(output);
  const host = (vscode as unknown as { cursor?: unknown }).cursor ? "cursor" : "vscode";
  let lastError: string | null = null;

  const emptyState: PanelState = {
    host,
    updatedAt: new Date().toISOString(),
    lastError: null,
    backend: backendManager.getSnapshot(),
    mcp: mcpRegistrar.getSnapshot(),
    health: null,
    recentTasks: [],
  };

  const provider = new TaskBridgeViewProvider(context.extensionUri, emptyState, async (command) => {
    await handleCommand(command);
  });

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = "taskBridge.focus";
  statusBar.show();

  let refreshTimer: NodeJS.Timeout | null = null;

  async function pushState(options?: { toast?: { level: "info" | "warning" | "error"; message: string }; autoRegister?: boolean }): Promise<void> {
    const backend = await backendManager.refresh();
    const api = new BackendApiClient(backend.port);
    let health: HealthSnapshot | null = null;
    let recentTasks: TaskSummary[] = [];

    if (backend.state === "running") {
      try {
        const [healthRaw, tasksRaw] = await Promise.all([api.health(), api.listTasks()]);
        health = mapHealth(healthRaw);
        recentTasks = summarizeTasks(tasksRaw);
        if (options?.autoRegister && vscode.workspace.getConfiguration("taskBridge").get<boolean>("autoRegisterMcp", true)) {
          await mcpRegistrar.register();
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
    }

    const state: PanelState = {
      host,
      updatedAt: new Date().toISOString(),
      lastError,
      backend: backendManager.getSnapshot(),
      mcp: mcpRegistrar.getSnapshot(),
      health,
      recentTasks,
    };

    provider.setState(state, {
      activationPrompt: readActivationPrompt(backendManager.getActivationPromptPath()),
      logLines: backendManager.getRecentLogLines(100),
    });
    if (options?.toast) {
      provider.showToast(options.toast.level, options.toast.message);
    }

    const status = state.backend.state === "running" ? "Running" : state.backend.state;
    const mcp = state.mcp.state === "registered" ? "MCP" : "No MCP";
    statusBar.text = `$(hubot) Task Bridge: ${status} · ${mcp}`;
    statusBar.tooltip = [
      `Backend: ${state.backend.state} (${state.backend.source})`,
      `MCP: ${state.mcp.state} (${state.mcp.mode})`,
      state.health ? `Queue: ${state.health.queueDepth} | Heartbeat: ${state.health.heartbeatCount}` : "Backend not healthy",
      lastError ? `Error: ${lastError}` : "",
    ].filter(Boolean).join("\n");
  }

  async function copyActivationPrompt(): Promise<void> {
    const promptPath = backendManager.getActivationPromptPath();
    if (!promptPath || !fs.existsSync(promptPath)) {
      throw new Error("Activation prompt file not found.");
    }
    const text = readActivationPrompt(promptPath);
    await vscode.env.clipboard.writeText(text);
  }

  async function openBackendLog(): Promise<void> {
    const logPath = backendManager.getLogPath();
    if (!logPath || !fs.existsSync(logPath)) {
      output.show(true);
      return;
    }
    await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(logPath));
  }

  async function handleCommand(command: WebviewCommand): Promise<void> {
    try {
      switch (command) {
        case "startBackend":
          lastError = null;
          await backendManager.start();
          await pushState({ toast: { level: "info", message: "Backend started." }, autoRegister: true });
          break;
        case "stopBackend":
          lastError = null;
          await backendManager.stop();
          await pushState({ toast: { level: "warning", message: "Backend stopped." } });
          break;
        case "restartBackend":
          lastError = null;
          await backendManager.restart();
          await pushState({ toast: { level: "info", message: "Backend restarted." }, autoRegister: true });
          break;
        case "refresh":
          await pushState({ toast: { level: "info", message: "State refreshed." } });
          break;
        case "registerMcp":
          lastError = null;
          await mcpRegistrar.register();
          await pushState({ toast: { level: "info", message: "MCP registered." } });
          break;
        case "unregisterMcp":
          lastError = null;
          await mcpRegistrar.unregister();
          await pushState({ toast: { level: "warning", message: "MCP removed." } });
          break;
        case "copyActivationPrompt":
          await copyActivationPrompt();
          provider.showToast("info", "Activation prompt copied to clipboard.");
          break;
        case "openBackendLog":
          await openBackendLog();
          break;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      output.appendLine(`[Task Bridge] ${lastError}`);
      provider.showToast("error", lastError);
      await pushState();
    }
  }

  context.subscriptions.push(
    output,
    statusBar,
    provider,
    backendManager,
    vscode.window.registerWebviewViewProvider(TaskBridgeViewProvider.viewType, provider),
    vscode.commands.registerCommand("taskBridge.focus", async () => {
      await vscode.commands.executeCommand("workbench.view.extension.taskBridge");
    }),
    vscode.commands.registerCommand("taskBridge.startBackend", () => handleCommand("startBackend")),
    vscode.commands.registerCommand("taskBridge.stopBackend", () => handleCommand("stopBackend")),
    vscode.commands.registerCommand("taskBridge.restartBackend", () => handleCommand("restartBackend")),
    vscode.commands.registerCommand("taskBridge.refresh", () => handleCommand("refresh")),
    vscode.commands.registerCommand("taskBridge.registerMcp", () => handleCommand("registerMcp")),
    vscode.commands.registerCommand("taskBridge.unregisterMcp", () => handleCommand("unregisterMcp")),
    vscode.commands.registerCommand("taskBridge.copyActivationPrompt", () => handleCommand("copyActivationPrompt")),
    vscode.commands.registerCommand("taskBridge.openBackendLog", () => handleCommand("openBackendLog")),
    {
      dispose: () => {
        if (refreshTimer) clearInterval(refreshTimer);
      },
    },
  );

  refreshTimer = setInterval(() => {
    void pushState({ autoRegister: false });
  }, 5000);

  if (vscode.workspace.getConfiguration("taskBridge").get<boolean>("autoStartBackend", false)) {
    void handleCommand("startBackend");
  } else {
    await pushState({ autoRegister: false });
  }
}

export function deactivate(): void {
  // VS Code disposes registered resources automatically.
}
