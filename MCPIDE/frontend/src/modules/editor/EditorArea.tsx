import { useCallback, useRef } from "react";
import Editor from "@monaco-editor/react";
import { X } from "lucide-react";
import { useStore } from "../../store/useStore";
import { electronFs } from "../../services/ipc";
import styles from "./EditorArea.module.css";

function langFromPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    js: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript",
    py: "python", json: "json", md: "markdown", html: "html", css: "css",
    scss: "scss", less: "less", yaml: "yaml", yml: "yaml", xml: "xml",
    sql: "sql", sh: "shell", bat: "bat", ps1: "powershell", java: "java",
    go: "go", rs: "rust", cpp: "cpp", c: "c", h: "c", cs: "csharp",
    rb: "ruby", php: "php", toml: "ini", ini: "ini", vue: "html",
    svelte: "html", txt: "plaintext",
  };
  return map[ext] || "plaintext";
}

export default function EditorArea() {
  const { tabs, activeTab, setActiveTab, closeTab, updateTabContent, markTabClean } =
    useStore();
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const current = tabs.find((t) => t.path === activeTab);

  const handleSave = useCallback(
    async (path: string, content: string) => {
      // Debounce: cancel any pending save for this file
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(async () => {
        try {
          const workspacePath = useStore.getState().workspacePath;
          if (workspacePath) {
            await electronFs.saveFile(workspacePath, path, content);
          }
          markTabClean(path);
        } catch (e: unknown) {
          alert(e instanceof Error ? e.message : "保存失败");
        }
      }, 200);
    },
    [markTabClean]
  );

  if (tabs.length === 0) {
    return (
      <div className={styles.welcome}>
        <div className={styles.welcomeInner}>
          <h2>MCP Task Bridge IDE</h2>
          <p>在左侧打开工作区并选择文件开始编辑</p>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
            或在底部面板发送任务给 Cursor Agent 处理
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.area}>
      <div className={styles.tabs}>
        {tabs.map((tab) => {
          const name = tab.path.split("/").pop() ?? tab.path;
          const isActive = tab.path === activeTab;
          return (
            <div
              key={tab.path}
              className={`${styles.tab} ${isActive ? styles.tabActive : ""}`}
              onClick={() => setActiveTab(tab.path)}
              title={tab.path}
            >
              <span className={styles.tabName}>
                {tab.dirty && <span className={styles.dot} />}
                {name}
              </span>
              <button
                className={styles.tabClose}
                onClick={(e) => {
                  e.stopPropagation();
                  if (tab.dirty && !window.confirm(`"${name}" 有未保存的修改，确定关闭吗？`)) return;
                  closeTab(tab.path);
                }}
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <div className={styles.editorWrap}>
        {current && current.binary ? (
          <div className={styles.binaryInfo}>
            <pre>{current.content}</pre>
          </div>
        ) : current ? (
          <Editor
            key={current.path}
            language={langFromPath(current.path)}
            value={current.content}
            theme="vs-dark"
            onChange={(v) => {
              if (v !== undefined) updateTabContent(current.path, v);
            }}
            onMount={(editor) => {
              editor.addCommand(
                2048 | 49,
                () => {
                  const val = editor.getValue();
                  handleSave(current.path, val);
                }
              );
            }}
            options={{
              fontSize: 14,
              fontFamily: "var(--font-mono)",
              minimap: { enabled: true },
              scrollBeyondLastLine: false,
              wordWrap: "off",
              automaticLayout: true,
              tabSize: 2,
              renderWhitespace: "selection",
              smoothScrolling: true,
              cursorSmoothCaretAnimation: "on",
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
