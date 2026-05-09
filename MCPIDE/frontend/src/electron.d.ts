/**
 * Global type declarations for Electron API exposed via preload script.
 * ⚠️ Canonical source: shared/electron-api.d.ts — keep in sync!
 */

interface ElectronFsAPI {
  openFolder: () => Promise<string | null>;
  getTree: (dirPath: string) => Promise<{ workspace_path: string; tree: import("./services/api").TreeNode[] }>;
  readFile: (rootDir: string, relPath: string) => Promise<{ path: string; content: string; size: number; binary: boolean }>;
  saveFile: (rootDir: string, relPath: string, content: string) => Promise<{ status: string; path: string }>;
  createFile: (rootDir: string, relPath: string, content?: string) => Promise<{ status: string; path: string }>;
  createDir: (rootDir: string, relPath: string) => Promise<{ status: string; path: string }>;
  delete: (rootDir: string, relPath: string) => Promise<{ status: string; path: string }>;
  rename: (rootDir: string, oldRelPath: string, newRelPath: string) => Promise<{ status: string; oldPath: string; newPath: string }>;
  exists: (rootDir: string, relPath: string) => Promise<boolean>;
}

interface ElectronTerminalAPI {
  available: () => Promise<boolean>;
  create: (options?: { cwd?: string; shell?: string; cols?: number; rows?: number }) => Promise<{ id: string; shell: string; cwd: string }>;
  write: (id: string, data: string) => Promise<void>;
  resize: (id: string, cols: number, rows: number) => Promise<void>;
  destroy: (id: string) => Promise<void>;
  list: () => Promise<{ id: string; cwd: string }[]>;
  onData: (callback: (id: string, data: string) => void) => () => void;
  onExit: (callback: (id: string, exitCode: number) => void) => () => void;
}

interface ElectronRecentAPI {
  list: () => Promise<{ path: string; name: string; openedAt: string }[]>;
  add: (folderPath: string) => Promise<{ status: string }>;
  clear: () => Promise<{ status: string }>;
}

interface ElectronAPI {
  isElectron: true;
  platform: string;
  getBackendStatus: () => Promise<{ running: boolean; port: number; pid: number | null }>;
  restartBackend: () => Promise<{ success: boolean }>;
  fs: ElectronFsAPI;
  terminal: ElectronTerminalAPI;
  recent: ElectronRecentAPI;
  onMenuEvent: (event: string, callback: (...args: any[]) => void) => () => void;
}

interface Window {
  electronAPI?: ElectronAPI;
}
