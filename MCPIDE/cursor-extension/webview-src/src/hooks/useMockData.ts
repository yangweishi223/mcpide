import { useState, useCallback } from "react";
import type {
  HostHealthPayload,
  HostTaskListPayload,
  HostMessage,
  HostTask,
} from "../types";

function makeHealth(overrides: Partial<HostHealthPayload> = {}): HostHealthPayload {
  return {
    backend_status: "running",
    mcp_status: "registered",
    port: 8765,
    executor: "Cursor",
    queue_depth: 0,
    pending_tasks: 2,
    completed_results: 14,
    heartbeat_count: 87,
    tasks_processed: 14,
    session_alive: true,
    session_started_at: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
    last_heartbeat_at: new Date(Date.now() - 1000 * 12).toISOString(),
    workspace_path: "f:\\Projects\\MyApp",
    ws_clients: 1,
    last_error: undefined,
    ...overrides,
  };
}

function makeTasks(): HostTask[] {
  return [
    {
      task_id: "a3f9d21c",
      status: "completed",
      content: "创建用户登录模块，包含注册和登录表单验证",
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
      completed_at: new Date(Date.now() - 1000 * 60 * 60 * 2 + 1000 * 45 * 1000).toISOString(),
    },
    {
      task_id: "b7e2a934",
      status: "completed",
      content: "优化数据库查询性能，添加必要的索引",
      created_at: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
      completed_at: new Date(Date.now() - 1000 * 60 * 60 * 5 + 1000 * 30 * 1000).toISOString(),
    },
    {
      task_id: "c91bf382",
      status: "assigned",
      content: "实现 WebSocket 实时通知功能",
      created_at: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
      assigned_at: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
    },
    {
      task_id: "d45c1287",
      status: "queued",
      content: "添加单元测试覆盖登录模块",
      created_at: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
    },
    {
      task_id: "e88d0391",
      status: "stalled",
      content: "修复文件上传大小限制问题",
      created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      assigned_at: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    },
  ];
}

const MOCK_ACTIVATION_WORD = "MCP-IDE-BRIDGE";

/**
 * Returns mock state + a simulateHost function for development / demo.
 * In production the real host injects state via postMessage.
 */
export function useMockData() {
  const [health, setHealth] = useState<HostHealthPayload>(makeHealth());
  const [tasks, setTasks] = useState<HostTask[]>(makeTasks());
  const [logLines, setLogLines] = useState<string[]>([
    "[12:01:01] [mcpide] INFO: MCP Task Bridge Server started on port 8765",
    "[12:01:02] [mcpide] INFO: MCP SSE endpoint: /mcp/sse",
    "[12:01:03] [mcpide] INFO: WebSocket endpoint: ws://127.0.0.1:8765/ws",
    "[12:01:10] [mcpide] INFO: Task queued: a3f9d21c",
    "[12:01:55] [mcpide] INFO: Result received: a3f9d21c (total: 1)",
    "[12:03:22] [mcpide] WARNING: Task stalled: e88d0391 (assigned 5m ago)",
    "[12:05:00] [mcpide] INFO: Cleanup: 0 memory, 2 DB record(s) removed",
  ]);
  const [activationWord, setActivationWord] = useState<string>(MOCK_ACTIVATION_WORD);
  const [errors, setErrors] = useState<string[]>([]);

  /** Called by useHostMessaging when a real host message arrives */
  const applyHostMessage = useCallback((msg: HostMessage) => {
    switch (msg.type) {
      case "health":
        setHealth(msg.payload as HostHealthPayload);
        break;
      case "task_list":
        setTasks((msg.payload as HostTaskListPayload).tasks);
        break;
      case "log_lines":
        setLogLines((msg.payload as string[]).slice(-100));
        break;
      case "activation_word":
        setActivationWord((msg.payload as { word: string }).word);
        break;
      case "error":
        setErrors((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] ${(msg.payload as { message: string }).message}`,
        ].slice(-10));
        break;
    }
  }, []);

  /** Demo helpers — simulate host messages from mock data */
  const simulateHost = useCallback((type: HostMessage["type"]) => {
    switch (type) {
      case "health":
        setHealth(makeHealth());
        break;
      case "task_list":
        setTasks(makeTasks());
        break;
      case "error":
        setErrors((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] [DEMO] 这是一条错误消息示例`,
        ].slice(-10));
        break;
      case "log_lines":
        setLogLines((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] [DEMO] 新日志条目`,
        ]);
        break;
    }
  }, []);

  return {
    health,
    tasks,
    logLines,
    activationWord,
    errors,
    applyHostMessage,
    simulateHost,
  };
}
