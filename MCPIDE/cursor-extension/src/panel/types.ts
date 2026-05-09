export type BackendState = "stopped" | "starting" | "running" | "stopping" | "error";
export type BackendSource = "managed" | "external" | "none";
export type McpState = "registered" | "unregistered" | "unsupported" | "error" | "unknown";
export type McpMode = "cursor-api" | "workspace-file" | "none" | "unknown";

export interface HealthSnapshot {
  status: string;
  queueDepth: number;
  pendingTasks: number;
  completedResults: number;
  sessionAlive: boolean;
  lastHeartbeatAt: string | null;
  heartbeatCount: number;
  tasksProcessed: number;
  serverStartedAt: string | null;
  workspacePath: string | null;
  wsClients: number;
}

export interface TaskSummary {
  taskId: string;
  status: string;
  preview: string;
  createdAt: string | null;
  completedAt: string | null;
}

export interface BackendSnapshot {
  state: BackendState;
  source: BackendSource;
  port: number;
  pid: number | null;
  pythonCommand: string | null;
  baseUrl: string;
  rootDir: string | null;
  logPath: string | null;
  lastError: string | null;
}

export interface McpSnapshot {
  state: McpState;
  mode: McpMode;
  serverName: string;
  url: string;
  lastRegisteredAt: string | null;
  lastError: string | null;
}

export interface PanelState {
  host: "cursor" | "vscode";
  updatedAt: string;
  lastError: string | null;
  backend: BackendSnapshot;
  mcp: McpSnapshot;
  health: HealthSnapshot | null;
  recentTasks: TaskSummary[];
}

export type WebviewCommand =
  | "startBackend"
  | "stopBackend"
  | "restartBackend"
  | "refresh"
  | "registerMcp"
  | "unregisterMcp"
  | "copyActivationPrompt"
  | "openBackendLog";

export interface CommandMessage {
  type: "taskBridge/command";
  command: WebviewCommand;
}

export interface StateMessage {
  type: "taskBridge/state";
  payload: PanelState;
}

export interface ToastMessage {
  type: "taskBridge/toast";
  level: "info" | "warning" | "error";
  message: string;
}

export type HostMessage = StateMessage | ToastMessage;
