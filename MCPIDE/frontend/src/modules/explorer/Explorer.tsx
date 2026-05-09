import { useState, useCallback, useEffect, useRef } from "react";
import {
  ChevronRight, ChevronDown, File, FileWarning,
  Folder, FolderOpen, RefreshCw,
} from "lucide-react";
import { useStore } from "../../store/useStore";
import { api, type TreeNode } from "../../services/api";
import { electronFs } from "../../services/ipc";
import styles from "./Explorer.module.css";

interface ContextMenuState {
  x: number;
  y: number;
  node: TreeNode | null;
  parentDir: string;
}

export default function Explorer() {
  const { workspacePath, tree, setWorkspace, setTree, openFile } = useStore();
  const [input, setInput] = useState(workspacePath ?? "");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const handleDirectoryPicker = useCallback(async () => {
    try {
      setLoading(true);
      setStatus("选择文件夹…");
      const dirPath = await electronFs.openFolder();
      if (!dirPath) { setStatus(""); return; }
      setStatus("读取文件树…");
      const result = await electronFs.getTree(dirPath);
      try { await api.setWorkspace(dirPath); } catch { /* non-critical */ }
      setWorkspace(result.workspace_path, result.tree);
      setInput(result.workspace_path);
      setStatus("");
    } catch (e: unknown) {
      setStatus("");
      alert(e instanceof Error ? e.message : "打开失败");
    } finally {
      setLoading(false);
    }
  }, [setWorkspace]);

  const handleOpen = useCallback(async () => {
    const p = input.trim();
    if (!p) return;
    try {
      setLoading(true);
      const result = await electronFs.getTree(p);
      try { await api.setWorkspace(p); } catch { /* non-critical */ }
      setWorkspace(result.workspace_path, result.tree);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "打开失败");
    } finally {
      setLoading(false);
    }
  }, [input, setWorkspace]);

  const refreshTree = useCallback(async () => {
    if (!workspacePath) return;
    try {
      const result = await electronFs.getTree(workspacePath);
      setTree(result.tree);
    } catch {}
  }, [setTree, workspacePath]);

  const handleFileClick = useCallback(
    async (filePath: string) => {
      if (!workspacePath) return;
      try {
        const f = await electronFs.readFile(workspacePath, filePath);
        openFile(filePath, f.content, f.binary);
      } catch (e: unknown) {
        alert(e instanceof Error ? e.message : "读取失败");
      }
    },
    [openFile, workspacePath],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, node: TreeNode | null, parentDir: string) => {
      e.preventDefault();
      e.stopPropagation();
      setCtxMenu({ x: e.clientX, y: e.clientY, node, parentDir });
    },
    [],
  );

  useEffect(() => {
    const close = () => setCtxMenu(null);
    if (ctxMenu) {
      window.addEventListener("click", close);
      window.addEventListener("contextmenu", close);
      return () => {
        window.removeEventListener("click", close);
        window.removeEventListener("contextmenu", close);
      };
    }
  }, [ctxMenu]);

  const ctxNewFile = useCallback(async () => {
    if (!workspacePath) return;
    const dir = ctxMenu?.node?.type === "dir" ? ctxMenu.node.path : ctxMenu?.parentDir ?? "";
    const name = prompt("新文件名：");
    if (!name) return;
    const relPath = dir ? `${dir}/${name}` : name;
    try {
      await electronFs.createFile(workspacePath, relPath);
      await refreshTree();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "创建失败");
    }
  }, [workspacePath, ctxMenu, refreshTree]);

  const ctxNewDir = useCallback(async () => {
    if (!workspacePath) return;
    const dir = ctxMenu?.node?.type === "dir" ? ctxMenu.node.path : ctxMenu?.parentDir ?? "";
    const name = prompt("新文件夹名：");
    if (!name) return;
    const relPath = dir ? `${dir}/${name}` : name;
    try {
      await electronFs.createDir(workspacePath, relPath);
      await refreshTree();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "创建失败");
    }
  }, [workspacePath, ctxMenu, refreshTree]);

  const ctxDelete = useCallback(async () => {
    if (!workspacePath || !ctxMenu?.node) return;
    const label = ctxMenu.node.type === "dir" ? "文件夹" : "文件";
    if (!window.confirm(`确定删除${label} "${ctxMenu.node.name}" 吗？`)) return;
    try {
      await electronFs.delete(workspacePath, ctxMenu.node.path);
      await refreshTree();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "删除失败");
    }
  }, [workspacePath, ctxMenu, refreshTree]);

  const ctxRename = useCallback(() => {
    if (!ctxMenu?.node) return;
    setRenaming(ctxMenu.node.path);
    setRenameValue(ctxMenu.node.name);
  }, [ctxMenu]);

  const commitRename = useCallback(async () => {
    if (!workspacePath || !renaming) return;
    const oldPath = renaming;
    const dir = oldPath.includes("/") ? oldPath.substring(0, oldPath.lastIndexOf("/")) : "";
    const newPath = dir ? `${dir}/${renameValue}` : renameValue;
    if (newPath === oldPath || !renameValue.trim()) {
      setRenaming(null);
      return;
    }
    try {
      await electronFs.rename(workspacePath, oldPath, newPath);
      await refreshTree();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "重命名失败");
    }
    setRenaming(null);
  }, [workspacePath, renaming, renameValue, refreshTree]);

  const ctxCopyPath = useCallback(() => {
    if (!ctxMenu?.node) return;
    const fullPath = workspacePath ? `${workspacePath}/${ctxMenu.node.path}` : ctxMenu.node.path;
    navigator.clipboard.writeText(fullPath.replace(/\//g, "\\"));
  }, [workspacePath, ctxMenu]);

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>资源管理器</span>
        <div style={{ display: "flex", gap: 2 }}>
          <button
            className={styles.iconBtn}
            onClick={handleDirectoryPicker}
            title="选择文件夹"
          >
            <FolderOpen size={14} />
          </button>
          {workspacePath && (
            <button className={styles.iconBtn} onClick={refreshTree} title="刷新">
              <RefreshCw size={14} />
            </button>
          )}
        </div>
      </div>
      <div className={styles.wsRow}>
        <input
          className={styles.input}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleOpen()}
          placeholder="输入文件夹路径"
          spellCheck={false}
        />
        <button className={styles.openBtn} onClick={handleOpen} disabled={loading}>
          {loading ? "…" : "打开"}
        </button>
      </div>
      {status && <div className={styles.progress}>{status}</div>}
      <div
        className={styles.treeWrap}
        onContextMenu={(e) => handleContextMenu(e, null, "")}
      >
        {tree.length === 0 ? (
          <div className={styles.empty}>
            点击 <FolderOpen size={12} style={{ verticalAlign: "middle" }} /> 选择本地文件夹
            <br />
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              或在上方输入路径后回车
            </span>
          </div>
        ) : (
          tree.map((node) => (
            <TreeItem
              key={node.path}
              node={node}
              depth={0}
              onFileClick={handleFileClick}
              onContextMenu={handleContextMenu}
              renaming={renaming}
              renameValue={renameValue}
              setRenameValue={setRenameValue}
              commitRename={commitRename}
            />
          ))
        )}
      </div>

      {ctxMenu && (
        <div className={styles.ctxMenu} style={{ left: ctxMenu.x, top: ctxMenu.y }}>
          <button className={styles.ctxItem} onClick={ctxNewFile}>新建文件</button>
          <button className={styles.ctxItem} onClick={ctxNewDir}>新建文件夹</button>
          {ctxMenu.node && (
            <>
              <div className={styles.ctxSep} />
              <button className={styles.ctxItem} onClick={ctxRename}>重命名</button>
              <button className={styles.ctxItem} onClick={ctxCopyPath}>复制路径</button>
              <div className={styles.ctxSep} />
              <button className={`${styles.ctxItem} ${styles.ctxDanger}`} onClick={ctxDelete}>删除</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TreeItem({
  node, depth, onFileClick, onContextMenu, renaming, renameValue, setRenameValue, commitRename,
}: {
  node: TreeNode;
  depth: number;
  onFileClick: (p: string) => void;
  onContextMenu: (e: React.MouseEvent, node: TreeNode, parentDir: string) => void;
  renaming: string | null;
  renameValue: string;
  setRenameValue: (v: string) => void;
  commitRename: () => void;
}) {
  const [open, setOpen] = useState(false);
  const activeTab = useStore((s) => s.activeTab);
  const isActive = node.type === "file" && activeTab === node.path;
  const isRenaming = renaming === node.path;
  const renameRef = useRef<HTMLInputElement>(null);
  const parentDir = node.path.includes("/") ? node.path.substring(0, node.path.lastIndexOf("/")) : "";

  useEffect(() => {
    if (isRenaming && renameRef.current) {
      renameRef.current.focus();
      const dotIdx = renameValue.lastIndexOf(".");
      renameRef.current.setSelectionRange(0, dotIdx > 0 ? dotIdx : renameValue.length);
    }
  }, [isRenaming]);

  if (node.type === "dir") {
    return (
      <>
        <div
          className={styles.item}
          style={{ paddingLeft: 12 + depth * 16 }}
          onClick={() => setOpen(!open)}
          onContextMenu={(e) => onContextMenu(e, node, parentDir)}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {open ? (
            <FolderOpen size={15} className={styles.iconFolder} />
          ) : (
            <Folder size={15} className={styles.iconFolder} />
          )}
          {isRenaming ? (
            <input
              ref={renameRef}
              className={styles.renameInput}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") commitRename();
              }}
              onClick={(e) => e.stopPropagation()}
              title="重命名"
            />
          ) : (
            <>
              <span className={styles.label}>{node.name}</span>
              {node.children && (
                <span style={{ marginLeft: "auto", fontSize: 10, color: "var(--text-muted)" }}>
                  {node.children.length}
                </span>
              )}
            </>
          )}
        </div>
        {open &&
          node.children?.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              onFileClick={onFileClick}
              onContextMenu={onContextMenu}
              renaming={renaming}
              renameValue={renameValue}
              setRenameValue={setRenameValue}
              commitRename={commitRename}
            />
          ))}
      </>
    );
  }

  return (
    <div
      className={`${styles.item} ${isActive ? styles.active : ""}`}
      style={{ paddingLeft: 12 + depth * 16 }}
      onClick={() => !isRenaming && onFileClick(node.path)}
      onContextMenu={(e) => onContextMenu(e, node, parentDir)}
    >
      <span style={{ width: 14 }} />
      {node.binary ? (
        <FileWarning size={15} className={styles.iconBinary} />
      ) : (
        <File size={15} className={styles.iconFile} />
      )}
      {isRenaming ? (
        <input
          ref={renameRef}
          className={styles.renameInput}
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") commitRename();
          }}
          onClick={(e) => e.stopPropagation()}
          title="重命名"
        />
      ) : (
        <span className={styles.label}>{node.name}</span>
      )}
    </div>
  );
}
