import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

export interface HealthResponse {
  status: string;
  queue_depth: number;
  pending_tasks: number;
  completed_results: number;
  session_alive: boolean;
  last_heartbeat_at: string | null;
  heartbeat_count: number;
  tasks_processed: number;
  server_started_at: string | null;
  workspace_path: string | null;
  ws_clients: number;
}

export interface TaskResult {
  task_id: string;
  status?: string;
  result?: string;
  created_at?: string;
  completed_at?: string;
  assigned_at?: string;
  content?: string;
  original_input?: string;
  original_content?: string;
}

export interface TaskListResponse {
  pending: TaskResult[];
  completed: TaskResult[];
  queue_depth: number;
}

function requestJson<T>(rawUrl: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(rawUrl);
    const client = parsed.protocol === "https:" ? https : http;
    const req = client.get(parsed, (res) => {
      if (!res.statusCode) {
        reject(new Error(`No status code for ${rawUrl}`));
        return;
      }
      if (res.statusCode >= 400) {
        reject(new Error(`HTTP ${res.statusCode} for ${rawUrl}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on("end", () => {
        try {
          const text = Buffer.concat(chunks).toString("utf-8");
          resolve(JSON.parse(text) as T);
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(5000, () => {
      req.destroy(new Error(`Request timed out: ${rawUrl}`));
    });
  });
}

export class BackendApiClient {
  constructor(private readonly port: number) {}

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  async health(): Promise<HealthResponse> {
    return requestJson<HealthResponse>(`${this.baseUrl}/health`);
  }

  async listTasks(): Promise<TaskListResponse> {
    return requestJson<TaskListResponse>(`${this.baseUrl}/tasks`);
  }

  async isHealthy(): Promise<boolean> {
    try {
      const health = await this.health();
      return health.status === "ok";
    } catch {
      return false;
    }
  }
}
