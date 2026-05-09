import { useState, useCallback } from "react";
import { useMockData } from "./hooks/useMockData";
import { useHostMessaging } from "./hooks/useHostMessaging";
import StatusBar from "./components/StatusBar";
import ActionButtons from "./components/ActionButtons";
import DataCards from "./components/DataCards";
import TaskList from "./components/TaskList";
import ErrorDisplay from "./components/ErrorDisplay";
import styles from "./App.module.css";
import type { WebviewCommand } from "./types";

export default function App() {
  const { health, tasks, errors, applyHostMessage } = useMockData();

  const { send } = useHostMessaging(applyHostMessage);

  const [copied, setCopied] = useState(false);

  const handleCommand = useCallback(
    (cmd: WebviewCommand) => {
      send(cmd);
    },
    [send],
  );

  const handleCopyWord = useCallback(() => {
    send({ type: "copy_activation_word" });
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [send]);

  return (
    <div className={styles.root}>
      {/* 1. Top Status Bar */}
      <StatusBar
        backendStatus={health.backend_status}
        mcpStatus={health.mcp_status}
        port={health.port}
        executor={health.executor}
        workspacePath={health.workspace_path}
      />

      {/* 2. Action Buttons */}
      <ActionButtons
        backendStatus={health.backend_status}
        onCommand={handleCommand}
        onCopyWord={handleCopyWord}
      />

      {/* 3. Data Cards */}
      <DataCards health={health} />

      {/* 4. Recent Tasks */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span>最近任务</span>
          <span className={styles.sectionCount}>{tasks.length}</span>
        </div>
        <TaskList tasks={tasks} />
      </div>

      {/* 5. Error / Log hints */}
      <ErrorDisplay errors={errors} />

      {/* Copy feedback */}
      {copied && (
        <div className={styles.toast}>激活词已复制到剪贴板</div>
      )}
    </div>
  );
}
