import { Files, MessageSquare, Search, Terminal } from "lucide-react";
import { useStore } from "../store/useStore";
import styles from "./ActivityBar.module.css";

export default function ActivityBar() {
  const { sidebarView, setSidebarView, sidebarOpen, toggleSidebar } = useStore();
  const { bottomPanel, setBottomPanel } = useStore();

  const handleClick = (view: "explorer" | "search" | "agent") => {
    if (sidebarView === view && sidebarOpen) toggleSidebar();
    else setSidebarView(view);
  };

  return (
    <div className={styles.bar}>
      <div className={styles.top}>
        <button
          className={`${styles.btn} ${sidebarView === "explorer" && sidebarOpen ? styles.active : ""}`}
          onClick={() => handleClick("explorer")}
          title="资源管理器"
        >
          <Files size={22} />
        </button>
        <button
          className={`${styles.btn} ${sidebarView === "search" && sidebarOpen ? styles.active : ""}`}
          onClick={() => handleClick("search")}
          title="搜索"
        >
          <Search size={22} />
        </button>
        <button
          className={`${styles.btn} ${sidebarView === "agent" && sidebarOpen ? styles.active : ""}`}
          onClick={() => handleClick("agent")}
          title="Agent 对话"
        >
          <MessageSquare size={22} />
        </button>
      </div>
      <div className={styles.bottom}>
        <button
          className={`${styles.btn} ${bottomPanel === "terminal" ? styles.active : ""}`}
          onClick={() => setBottomPanel("terminal")}
          title="终端"
        >
          <Terminal size={22} />
        </button>
      </div>
    </div>
  );
}
