/**
 * File System IPC Handlers — Electron Main Process
 * ==================================================
 * Provides direct file system access to the renderer process
 * via IPC, eliminating the need for HTTP upload workflows.
 */

import { ipcMain, dialog, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

/**
 * Load shared constants from shared/constants.json — single source of truth.
 * Falls back to hardcoded defaults if file not found.
 */
function loadSharedConstants(): { BINARY_EXTS: string[]; IGNORE_DIRS: string[] } {
  try {
    const jsonPath = path.join(__dirname, "..", "..", "shared", "constants.json");
    const data = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
    return data;
  } catch {
    // Fallback defaults
    return {
      BINARY_EXTS: [
        ".exe", ".dll", ".so", ".dylib", ".o", ".obj", ".bin", ".dat",
        ".pyc", ".pyo", ".pyz", ".pkg", ".class",
        ".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".rar", ".jar", ".whl",
        ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".svg",
        ".mp3", ".mp4", ".avi", ".mov", ".mkv", ".wav", ".flac",
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
        ".db", ".sqlite", ".sqlite3", ".mdb",
        ".ttf", ".otf", ".woff", ".woff2", ".eot",
      ],
      IGNORE_DIRS: [
        ".git", ".svn", ".hg", "node_modules", "__pycache__", ".venv", "venv",
        ".tox", ".mypy_cache", ".pytest_cache", "dist", "build", ".next",
        ".nuxt", ".idea", ".vs", ".vscode", "target", "bin", "obj",
      ],
    };
  }
}

const _shared = loadSharedConstants();

/** Binary file extensions — loaded from shared/constants.json */
const BINARY_EXTS = new Set(_shared.BINARY_EXTS);

/** Directories to skip — loaded from shared/constants.json */
const SKIP_DIRS = new Set(_shared.IGNORE_DIRS);

interface TreeNode {
  name: string;
  path: string;
  type: "file" | "dir";
  size?: number;
  binary?: boolean;
  children?: TreeNode[];
}

function isBinaryExt(filePath: string): boolean {
  return BINARY_EXTS.has(path.extname(filePath).toLowerCase());
}

/**
 * Safe path traversal check — works for both existing and non-existing paths.
 * For existing paths, resolves symlinks via realpathSync.
 * For non-existing paths, uses path.resolve + normalize.
 */
function isPathSafe(targetPath: string, rootDir: string): boolean {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  try {
    if (fs.existsSync(resolvedTarget) && fs.existsSync(resolvedRoot)) {
      return fs.realpathSync(resolvedTarget).startsWith(fs.realpathSync(resolvedRoot));
    }
  } catch {
    // fall through to normalize-based check
  }
  return path.normalize(resolvedTarget + path.sep).startsWith(path.normalize(resolvedRoot + path.sep))
    || path.normalize(resolvedTarget) === path.normalize(resolvedRoot);
}

/**
 * Recursively build the file tree for a directory.
 */
function buildTree(
  rootDir: string,
  relPath: string = "",
  depth: number = 0,
  maxDepth: number = 8,
): TreeNode[] {
  if (depth > maxDepth) return [];

  const fullDir = relPath ? path.join(rootDir, relPath) : rootDir;
  if (!fs.existsSync(fullDir) || !fs.statSync(fullDir).isDirectory()) return [];

  let entries: string[];
  try {
    entries = fs.readdirSync(fullDir);
  } catch {
    return [];
  }

  // Sort: directories first, then alphabetical
  entries.sort((a, b) => {
    const aIsDir = fs.statSync(path.join(fullDir, a)).isDirectory();
    const bIsDir = fs.statSync(path.join(fullDir, b)).isDirectory();
    if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
    return a.toLowerCase().localeCompare(b.toLowerCase());
  });

  const nodes: TreeNode[] = [];

  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;

    const childFull = path.join(fullDir, name);
    const childRel = relPath ? `${relPath}/${name}` : name;

    let stat: fs.Stats;
    try {
      stat = fs.statSync(childFull);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      const children = buildTree(rootDir, childRel, depth + 1, maxDepth);
      nodes.push({
        name,
        path: childRel,
        type: "dir",
        children,
      });
    } else {
      nodes.push({
        name,
        path: childRel,
        type: "file",
        size: stat.size,
        binary: isBinaryExt(childFull),
      });
    }
  }

  return nodes;
}

/**
 * Register all file-system IPC handlers.
 * Call this once in main.ts during app initialization.
 */
export function registerFileSystemIPC(): void {
  /** Show native folder picker dialog */
  ipcMain.handle("fs:openFolder", async () => {
    const win = BrowserWindow.getFocusedWindow();
    if (!win) return null;

    const result = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
      title: "选择文件夹",
    });

    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  /** Build file tree for a directory */
  ipcMain.handle("fs:getTree", (_event, dirPath: string) => {
    if (!fs.existsSync(dirPath)) {
      throw new Error(`路径不存在: ${dirPath}`);
    }
    const tree = buildTree(dirPath);
    return { workspace_path: dirPath, tree };
  });

  /** Read a file's content */
  ipcMain.handle("fs:readFile", (_event, rootDir: string, relPath: string) => {
    const fullPath = path.join(rootDir, relPath);

    // Security: prevent path traversal
    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }

    if (!fs.existsSync(fullPath)) {
      throw new Error(`文件不存在: ${relPath}`);
    }

    const stat = fs.statSync(fullPath);
    const isBin = isBinaryExt(fullPath);

    if (isBin) {
      const ext = path.extname(fullPath).toLowerCase();
      return {
        path: relPath,
        content: `[二进制文件] ${path.basename(fullPath)}\n类型: ${ext || "未知"}\n大小: ${humanSize(stat.size)}\n\n此文件为二进制格式，无法在编辑器中预览。`,
        size: stat.size,
        binary: true,
      };
    }

    const content = fs.readFileSync(fullPath, "utf-8");
    return { path: relPath, content, size: content.length, binary: false };
  });

  /** Save file content */
  ipcMain.handle("fs:saveFile", (_event, rootDir: string, relPath: string, content: string) => {
    const fullPath = path.join(rootDir, relPath);

    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }

    // Ensure parent directory exists
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, "utf-8");
    return { status: "ok", path: relPath };
  });

  /** Create a new file */
  ipcMain.handle("fs:createFile", (_event, rootDir: string, relPath: string, content: string = "") => {
    const fullPath = path.join(rootDir, relPath);

    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }

    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, "utf-8");
    return { status: "ok", path: relPath };
  });

  /** Create a new directory */
  ipcMain.handle("fs:createDir", (_event, rootDir: string, relPath: string) => {
    const fullPath = path.join(rootDir, relPath);

    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }

    fs.mkdirSync(fullPath, { recursive: true });
    return { status: "ok", path: relPath };
  });

  /** Delete a file or directory */
  ipcMain.handle("fs:delete", (_event, rootDir: string, relPath: string) => {
    const fullPath = path.join(rootDir, relPath);

    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }

    if (!fs.existsSync(fullPath)) {
      throw new Error(`路径不存在: ${relPath}`);
    }

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(fullPath);
    }
    return { status: "ok", path: relPath };
  });

  /** Rename / move a file or directory */
  ipcMain.handle("fs:rename", (_event, rootDir: string, oldRelPath: string, newRelPath: string) => {
    const oldFull = path.join(rootDir, oldRelPath);
    const newFull = path.join(rootDir, newRelPath);

    if (!isPathSafe(oldFull, rootDir)) {
      throw new Error("路径越界");
    }
    if (!isPathSafe(newFull, rootDir)) {
      throw new Error("目标路径越界");
    }

    if (!fs.existsSync(oldFull)) {
      throw new Error(`路径不存在: ${oldRelPath}`);
    }
    if (fs.existsSync(newFull)) {
      throw new Error(`目标已存在: ${newRelPath}`);
    }

    fs.mkdirSync(path.dirname(newFull), { recursive: true });
    fs.renameSync(oldFull, newFull);
    return { status: "ok", oldPath: oldRelPath, newPath: newRelPath };
  });

  /** Check if path exists (scoped to rootDir) */
  ipcMain.handle("fs:exists", (_event, rootDir: string, relPath: string) => {
    const fullPath = path.join(rootDir, relPath);
    if (!isPathSafe(fullPath, rootDir)) {
      throw new Error("路径越界");
    }
    return fs.existsSync(fullPath);
  });
}

function humanSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let size = bytes;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return i === 0 ? `${size} B` : `${size.toFixed(1)} ${units[i]}`;
}
