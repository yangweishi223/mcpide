import type { HostHealthPayload } from "../types";
import styles from "./DataCards.module.css";

interface Props {
  health: HostHealthPayload;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  const ss = d.getSeconds().toString().padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function fmtDuration(iso: string | null): string {
  if (!iso) return "—";
  const sec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (sec < 0) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

export default function DataCards({ health }: Props) {
  return (
    <div className={styles.root}>
      <Card label="队列深度" value={health.queue_depth} unit="项" />
      <Card label="Pending" value={health.pending_tasks} unit="项" />
      <Card label="已完成" value={health.completed_results} unit="项" />
      <Card label="心跳计数" value={health.heartbeat_count} unit="次" />
      <Card label="已处理" value={health.tasks_processed} unit="项" />
      <Card
        label="会话存活"
        value={health.session_alive ? "Yes" : "No"}
        valueClass={health.session_alive ? styles.green : styles.red}
      />
      <Card label="WS 客户端" value={health.ws_clients} unit="个" />
      <Card label="启动时间" value={fmtDuration(health.session_started_at)} />
      <Card label="最后心跳" value={fmtTime(health.last_heartbeat_at)} />
    </div>
  );
}

function Card({
  label,
  value,
  unit,
  valueClass,
}: {
  label: string;
  value: string | number;
  unit?: string;
  valueClass?: string;
}) {
  return (
    <div className={styles.card}>
      <span className={styles.label}>{label}</span>
      <span className={`${styles.value} ${valueClass ?? ""}`}>
        {value}
        {unit && <span className={styles.unit}>{unit}</span>}
      </span>
    </div>
  );
}
