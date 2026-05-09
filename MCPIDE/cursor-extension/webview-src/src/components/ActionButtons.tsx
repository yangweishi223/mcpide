import type { WebviewCommand } from "../types";
import styles from "./ActionButtons.module.css";

interface Props {
  backendStatus: "running" | "stopped" | "starting" | "error";
  onCommand: (cmd: WebviewCommand) => void;
  onCopyWord: () => void;
}

export default function ActionButtons({ backendStatus, onCommand, onCopyWord }: Props) {
  return (
    <div className={styles.root}>
      <button
        className={styles.btn}
        onClick={() => onCommand({ type: "start" })}
        disabled={backendStatus === "running" || backendStatus === "starting"}
        title="启动 Backend"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M4 2l10 6-10 6z" />
        </svg>
        启动
      </button>

      <button
        className={styles.btn}
        onClick={() => onCommand({ type: "stop" })}
        disabled={backendStatus === "stopped"}
        title="停止 Backend"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <rect x="3" y="3" width="10" height="10" />
        </svg>
        停止
      </button>

      <button
        className={styles.btn}
        onClick={() => onCommand({ type: "restart" })}
        disabled={backendStatus === "starting"}
        title="重启 Backend"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M8 2a6 6 0 1 0 6 6h-1.5a4.5 4.5 0 1 1-4.5-4.5V2z" />
        </svg>
        重启
      </button>

      <button
        className={`${styles.btn} ${styles.btnSecondary}`}
        onClick={() => onCommand({ type: "refresh" })}
        title="刷新状态"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M13.65 2.35A8 8 0 1 0 16 8h-2a6 6 0 1 1-1.76-4.24L10 6h6V0z" />
        </svg>
        刷新
      </button>

      <button
        className={`${styles.btn} ${styles.btnSecondary}`}
        onClick={onCopyWord}
        title="复制激活词"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25z" />
          <path d="M5 1a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 5 1zM2.25 5h11.5a.25.25 0 0 0 .25-.25v-1.5a.25.25 0 0 0-.25-.25H2.25a.25.25 0 0 0-.25.25v1.5c0 .138.112.25.25.25z" />
        </svg>
        复制激活词
      </button>

      <button
        className={`${styles.btn} ${styles.btnSecondary}`}
        onClick={() => onCommand({ type: "open_log" })}
        title="打开日志文件"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M3 1.75a.75.75 0 0 0 0 1.5h9a.75.75 0 0 0 0-1.5zM2.5 5a.75.75 0 0 1 .75-.75h9a.75.75 0 0 1 0 1.5H3.25A.75.75 0 0 1 2.5 5zm.75 3h9a.75.75 0 0 0 0-1.5H3.25a.75.75 0 0 0 0 1.5zm0 3h6a.75.75 0 0 0 0-1.5H3.25a.75.75 0 0 0 0 1.5zm0 3h9a.75.75 0 0 0 0-1.5H3.25a.75.75 0 0 0 0 1.5z" />
        </svg>
        日志
      </button>
    </div>
  );
}
