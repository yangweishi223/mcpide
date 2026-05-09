import styles from "./ErrorDisplay.module.css";

interface Props {
  errors: string[];
}

export default function ErrorDisplay({ errors }: Props) {
  if (errors.length === 0) {
    return (
      <div className={styles.root}>
        <div className={styles.header}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
            <path d="M8 .5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM7 4.25a.75.75 0 0 1 1.5 0v3.5a.75.75 0 0 1-1.5 0v-3.5zm1.5 6.5a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0z" />
          </svg>
          错误 / 警告
        </div>
        <div className={styles.empty}>暂无错误或警告</div>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <path d="M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575zm-1.763-.707c.461-1.143.461-1.963 0-2.106L5.372.914a1.75 1.75 0 0 1-1.088-1.088l11.378-6.793a.25.25 0 0 1 .124-.124z" />
        </svg>
        错误 / 警告
        <span className={styles.count}>{errors.length}</span>
      </div>
      <div className={styles.list}>
        {errors.map((err, i) => (
          <div key={i} className={styles.item}>{err}</div>
        ))}
      </div>
    </div>
  );
}
