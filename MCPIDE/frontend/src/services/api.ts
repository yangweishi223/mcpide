const API_BASE = "http://127.0.0.1:8765";

/** Report errors to the global store for StatusBar display */
function reportError(msg: string): void {
  try {
    // Dynamic import to avoid circular dependency at module level
    const { useStore } = require("../store/useStore");
    useStore.getState().setLastError(msg);
  } catch {
    // Store not available yet
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const msg = err.detail || res.statusText;
    reportError(msg);
    throw new Error(msg);
  }
  return res.json();
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface HealthData {
  status: string;
  queue_depth: number;
  pending_tasks: number;
  completed_results: number;
  session_alive: boolean;
  last_heartbeat_at: string | null;
  heartbeat_count: number;
  tasks_processed: number;
  server_started_at: string;
  workspace_path: string | null;
  ws_clients: number;
}

export interface TreeNode {
  name: string;
  path: string;
  type: "file" | "dir";
  size?: number;
  binary?: boolean;
  children?: TreeNode[];
}

export interface TaskResult {
  task_id: string;
  status?: string;
  result?: string;
  completed_at?: string;
  original_content?: string;
  original_input?: string;
  content?: string;
  created_at?: string;
  assigned_at?: string;
}

export const api = {
  health: () => request<HealthData>("/health"),

  setWorkspace: (path: string) =>
    post<{ status: string; workspace_path: string }>("/workspace", { path }),

  getWorkspace: () =>
    request<{ workspace_path: string | null }>("/workspace"),

  getTree: () =>
    request<{ workspace_path: string; tree: TreeNode[] }>("/workspace/tree"),

  readFile: (path: string) =>
    request<{ path: string; content: string; size: number; binary?: boolean }>(
      `/workspace/file?path=${encodeURIComponent(path)}`
    ),

  saveFile: (path: string, content: string) =>
    post<{ status: string; path: string }>("/workspace/save", { path, content }),

  postTask: (content: string, images?: {filename: string; base64_data: string; mime_type: string}[], workspace_path?: string | null) =>
    post<{ status: string; task_id: string }>("/task", { content, images, workspace_path: workspace_path || undefined }),

  getResult: (taskId: string) => request<TaskResult>(`/result/${taskId}`),

  listTasks: () =>
    request<{ pending: TaskResult[]; completed: TaskResult[]; queue_depth: number }>("/tasks"),

  cancelTask: (taskId: string) =>
    post<{ status: string; task_id: string }>(`/tasks/${taskId}/cancel`, {}),

  retryTask: (taskId: string) =>
    post<{ status: string; task_id: string }>(`/tasks/${taskId}/retry`, {}),

  clearHistory: () =>
    post<{ status: string; removed: number }>("/tasks/clear-history", {}),

  taskStats: () =>
    request<Record<string, number>>("/tasks/stats"),
};
