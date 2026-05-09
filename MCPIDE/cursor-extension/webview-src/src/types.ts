// ─── Host → Webview Messages ────────────────────────────────────────────────

export type BackendStatus = "running" | "stopped" | "starting" | "error";
export type McpStatus = "registered" | "unregistered" | "unknown";

export interface HostHealthPayload {
  backend_status: BackendStatus;
  mcp_status: McpStatus;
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

export interface HostTaskListPayload {
  tasks: HostTask[];
}

export interface HostTask {
  task_id: string;
  status: "queued" | "assigned" | "completed" | "stalled" | "cancelled";
  content: string;
  created_at: string;
  completed_at?: string;
  assigned_at?: string;
}

export interface HostMessage {
  type:
    | "health"
    | "task_list"
    | "log_lines"
    | "activation_word"
    | "error";
  payload: unknown;
}

// ─── Webview → Host Messages ─────────────────────────────────────────────────

export type WebviewCommand =
  | { type: "start" }
  | { type: "stop" }
  | { type: "restart" }
  | { type: "refresh" }
  | { type: "copy_activation_word" }
  | { type: "open_log" };

export interface WebviewMessage {
  type: string;
  command?: string;
  value?: unknown;
}

// ─── Injected State ───────────────────────────────────────────────────────────

export interface InjectedState {
  health: HostHealthPayload;
  tasks: HostTask[];
  logLines: string[];
  activationWord: string;
  errors: string[];
}
