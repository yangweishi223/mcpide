import { useEffect, useRef, useState, useCallback } from "react";
import { Terminal as TermIcon, Plus, X } from "lucide-react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { useStore } from "../../store/useStore";
import styles from "./TerminalPanel.module.css";

interface TermTab {
  id: string;
  shell: string;
  cwd: string;
}

export default function TerminalPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const workspacePath = useStore((s) => s.workspacePath);
  const cleanupRef = useRef<(() => void)[]>([]);

  // Check terminal availability
  useEffect(() => {
    if (!window.electronAPI?.terminal) {
      setAvailable(false);
      return;
    }
    window.electronAPI.terminal.available().then(setAvailable);
  }, []);

  // Create a new terminal
  const createTerminal = useCallback(async () => {
    if (!window.electronAPI?.terminal) return;

    const result = await window.electronAPI.terminal.create({
      cwd: workspacePath || undefined,
    });

    setTabs((prev) => [...prev, { id: result.id, shell: result.shell, cwd: result.cwd }]);
    setActiveId(result.id);
  }, [workspacePath]);

  // Close a terminal
  const closeTerminal = useCallback(async (id: string) => {
    if (!window.electronAPI?.terminal) return;
    await window.electronAPI.terminal.destroy(id);
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeId === id) {
        setActiveId(next.length > 0 ? next[next.length - 1].id : null);
      }
      return next;
    });
  }, [activeId]);

  // Initialize xterm.js when active terminal changes
  useEffect(() => {
    if (!activeId || !containerRef.current || !window.electronAPI?.terminal) return;

    // Clean up previous terminal
    if (terminalRef.current) {
      terminalRef.current.dispose();
    }

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', monospace",
      theme: {
        background: "#1e1e1e",
        foreground: "#cccccc",
        cursor: "#aeafad",
        selectionBackground: "#264f78",
      },
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    term.open(containerRef.current);

    // Small delay to ensure container is laid out
    requestAnimationFrame(() => {
      try { fitAddon.fit(); } catch {}
    });

    terminalRef.current = term;
    fitAddonRef.current = fitAddon;

    // Forward keystrokes to backend
    const disposeOnData = term.onData((data) => {
      window.electronAPI?.terminal.write(activeId, data);
    });

    // Listen for output from backend
    const unsubData = window.electronAPI.terminal.onData((id, data) => {
      if (id === activeId) {
        term.write(data);
      }
    });

    // Listen for terminal exit
    const unsubExit = window.electronAPI.terminal.onExit((id, _exitCode) => {
      if (id === activeId) {
        term.write("\r\n[进程已退出]\r\n");
      }
    });

    // Handle resize
    const disposeOnResize = term.onResize(({ cols, rows }) => {
      window.electronAPI?.terminal.resize(activeId, cols, rows);
    });

    // Observe container size changes
    const resizeObserver = new ResizeObserver(() => {
      try { fitAddon.fit(); } catch {}
    });
    resizeObserver.observe(containerRef.current);

    // Cleanup
    cleanupRef.current.forEach((fn) => fn());
    cleanupRef.current = [
      () => disposeOnData.dispose(),
      () => disposeOnResize.dispose(),
      unsubData,
      unsubExit,
      () => resizeObserver.disconnect(),
    ];

    return () => {
      cleanupRef.current.forEach((fn) => fn());
      cleanupRef.current = [];
      term.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
    };
  }, [activeId]);

  // Auto-create first terminal
  useEffect(() => {
    if (available && tabs.length === 0) {
      createTerminal();
    }
  }, [available, tabs.length, createTerminal]);

  // node-pty not available
  if (available === false) {
    return (
      <div className={styles.panel}>
        <div className={styles.placeholder}>
          <TermIcon size={28} strokeWidth={1.5} />
          <p>终端功能不可用</p>
          <p className={styles.sub}>请安装 node-pty: npm install node-pty</p>
        </div>
      </div>
    );
  }

  // Loading
  if (available === null) {
    return (
      <div className={styles.panel}>
        <div className={styles.placeholder}>
          <p>正在检查终端…</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.tabBar}>
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`${styles.tab} ${t.id === activeId ? styles.active : ""}`}
            onClick={() => setActiveId(t.id)}
          >
            <TermIcon size={12} />
            <span>{t.shell.split(/[/\\]/).pop()}</span>
            <button
              className={styles.closeBtn}
              onClick={(e) => { e.stopPropagation(); closeTerminal(t.id); }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
        <button className={styles.addBtn} onClick={createTerminal} title="新建终端">
          <Plus size={14} />
        </button>
      </div>
      <div ref={containerRef} className={styles.termContainer} />
    </div>
  );
}

