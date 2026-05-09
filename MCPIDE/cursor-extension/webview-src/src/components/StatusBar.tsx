import type { BackendStatus, McpStatus } from "../types";
import styles from "./StatusBar.module.css";

interface Props {
  backendStatus: BackendStatus;
  mcpStatus: McpStatus;
  port: number;
  executor: string;
  workspacePath: string | null;
}

const BACKEND_LABELS: Record<BackendStatus, string> = {
  running: "Running",
  stopped: "Stopped",
  starting: "Starting…",
  error: "Error",
};

const MCP_LABELS: Record<McpStatus, string> = {
  registered: "Registered",
  unregistered: "Unregistered",
  unknown: "Unknown",
};

export default function StatusBar({ backendStatus, mcpStatus, port, executor, workspacePath }: Props) {
  return (
    <div className={styles.root}>
      <div className={styles.left}>
        <span className={`${styles.dot} ${styles[backendStatus]}`} />
        <span className={styles.label}>Backend</span>
        <span className={styles.value}>{BACKEND_LABELS[backendStatus]}</span>

        <span className={styles.sep} />

        <span className={`${styles.dot} ${styles[mcpStatus]}`} />
        <span className={styles.label}>MCP</span>
        <span className={styles.value}>{MCP_LABELS[mcpStatus]}</span>

        <span className={styles.sep} />

        <span className={styles.label}>Port</span>
        <span className={styles.value}>{port}</span>

        <span className={styles.sep} />

        <span className={styles.label}>Executor</span>
        <span className={styles.value}>{executor}</span>
      </div>

      {workspacePath && (
        <div className={styles.right} title={workspacePath}>
          <span className={styles.workspacePath}>
            {workspacePath.length > 40 ? "…" + workspacePath.slice(-40) : workspacePath}
          </span>
        </div>
      )}
    </div>
  );
}
