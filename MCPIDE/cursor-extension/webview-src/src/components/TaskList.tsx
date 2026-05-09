import type { HostTask } from "../types";
import styles from "./TaskList.module.css";

interface Props {
  tasks: HostTask[];
}

function fmtDate(iso: string | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const mm = (d.getMonth() + 1).toString().padStart(2, "0");
  const dd = d.getDate().toString().padStart(2, "0");
  const hh = d.getHours().toString().padStart(2, "0");
  const min = d.getMinutes().toString().padStart(2, "0");
  return `${mm}-${dd} ${hh}:${min}`;
}

function truncate(text: string, max: number): string {
  const cleaned = text.replace(/\n/g, " ").trim();
  return cleaned.length > max ? cleaned.slice(0, max) + "…" : cleaned;
}

const STATUS_LABELS: Record<string, string> = {
  queued: "排队中",
  assigned: "执行中",
  completed: "已完成",
  stalled: "已卡住",
  cancelled: "已取消",
};

export default function TaskList({ tasks }: Props) {
  if (tasks.length === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}>
          <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
            <path d="M3 1.75a.75.75 0 0 0 0 1.5h10a.75.75 0 0 0 0-1.5zm0 4a.75.75 0 0 0 0 1.5h10a.75.75 0 0 0 0-1.5zm0 4a.75.75 0 0 0 0 1.5h6a.75.75 0 0 0 0-1.5z" />
          </svg>
        </span>
        暂无任务记录
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Task ID</th>
            <th>状态</th>
            <th>内容</th>
            <th>创建</th>
            <th>完成</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.task_id} className={`${styles.row} ${styles[task.status]}`}>
              <td>
                <span className={styles.taskId}>{task.task_id}</span>
              </td>
              <td>
                <span className={`${styles.badge} ${styles[task.status]}`}>
                  {STATUS_LABELS[task.status] ?? task.status}
                </span>
              </td>
              <td className={styles.content} title={task.content}>
                {truncate(task.content, 48)}
              </td>
              <td className={styles.time}>{fmtDate(task.created_at)}</td>
              <td className={styles.time}>{fmtDate(task.completed_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
