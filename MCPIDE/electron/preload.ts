/**
 * MCP Task Bridge — Electron Preload Script
 * ==========================================
 * Exposes a safe, minimal API to the renderer process via contextBridge.
 * This is the ONLY bridge between Node.js and the browser context.
 *
 * Phase 1: Backend status & platform info
 * Phase 2: File system operations
 * Phase 3: Terminal operations
 * Phase 4: Recent folders & menu events
 */

import { contextBridge, ipcRenderer } from "electron";

// Expose to window.electronAPI
contextBridge.exposeInMainWorld("electronAPI", {
  /** Check if running inside Electron */
  isElectron: true,

  /** Platform info */
  platform: process.platform,

  // ── Backend Management ──

  /** Get Python backend status */
  getBackendStatus: (): Promise<{ running: boolean; port: number; pid: number | null }> =>
    ipcRenderer.invoke("backend:status"),

  /** Restart the Python backend */
  restartBackend: (): Promise<{ success: boolean }> =>
    ipcRenderer.invoke("backend:restart"),

  // ── Phase 2: File System ──
  fs: {
    /** Show native folder picker, returns path or null */
    openFolder: (): Promise<string | null> =>
      ipcRenderer.invoke("fs:openFolder"),

    /** Build file tree for a directory */
    getTree: (dirPath: string): Promise<{ workspace_path: string; tree: any[] }> =>
      ipcRenderer.invoke("fs:getTree", dirPath),

    /** Read a file (returns { path, content, size, binary }) */
    readFile: (rootDir: string, relPath: string): Promise<{ path: string; content: string; size: number; binary: boolean }> =>
      ipcRenderer.invoke("fs:readFile", rootDir, relPath),

    /** Save file content */
    saveFile: (rootDir: string, relPath: string, content: string): Promise<{ status: string; path: string }> =>
      ipcRenderer.invoke("fs:saveFile", rootDir, relPath, content),

    /** Create a new file */
    createFile: (rootDir: string, relPath: string, content?: string): Promise<{ status: string; path: string }> =>
      ipcRenderer.invoke("fs:createFile", rootDir, relPath, content ?? ""),

    /** Create a new directory */
    createDir: (rootDir: string, relPath: string): Promise<{ status: string; path: string }> =>
      ipcRenderer.invoke("fs:createDir", rootDir, relPath),

    /** Delete a file or directory */
    delete: (rootDir: string, relPath: string): Promise<{ status: string; path: string }> =>
      ipcRenderer.invoke("fs:delete", rootDir, relPath),

    /** Rename / move a file or directory */
    rename: (rootDir: string, oldRelPath: string, newRelPath: string): Promise<{ status: string; oldPath: string; newPath: string }> =>
      ipcRenderer.invoke("fs:rename", rootDir, oldRelPath, newRelPath),

    /** Check if path exists (scoped to rootDir) */
    exists: (rootDir: string, relPath: string): Promise<boolean> =>
      ipcRenderer.invoke("fs:exists", rootDir, relPath),
  },

  // ── Phase 3: Terminal ──
  terminal: {
    /** Check if terminal functionality is available (node-pty installed) */
    available: (): Promise<boolean> =>
      ipcRenderer.invoke("terminal:available"),

    /** Create a new terminal instance */
    create: (options?: { cwd?: string; shell?: string; cols?: number; rows?: number }): Promise<{ id: string; shell: string; cwd: string }> =>
      ipcRenderer.invoke("terminal:create", options),

    /** Write data to terminal */
    write: (id: string, data: string): Promise<void> =>
      ipcRenderer.invoke("terminal:write", id, data),

    /** Resize terminal */
    resize: (id: string, cols: number, rows: number): Promise<void> =>
      ipcRenderer.invoke("terminal:resize", id, cols, rows),

    /** Destroy a terminal */
    destroy: (id: string): Promise<void> =>
      ipcRenderer.invoke("terminal:destroy", id),

    /** List active terminals */
    list: (): Promise<{ id: string; cwd: string }[]> =>
      ipcRenderer.invoke("terminal:list"),

    /** Listen for terminal output data */
    onData: (callback: (id: string, data: string) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, id: string, data: string) => callback(id, data);
      ipcRenderer.on("terminal:data", handler);
      return () => ipcRenderer.removeListener("terminal:data", handler);
    },

    /** Listen for terminal exit */
    onExit: (callback: (id: string, exitCode: number) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, id: string, exitCode: number) => callback(id, exitCode);
      ipcRenderer.on("terminal:exit", handler);
      return () => ipcRenderer.removeListener("terminal:exit", handler);
    },
  },

  // ── Phase 4: Recent Folders ──
  recent: {
    list: (): Promise<{ path: string; name: string; openedAt: string }[]> =>
      ipcRenderer.invoke("recent:list"),
    add: (folderPath: string): Promise<{ status: string }> =>
      ipcRenderer.invoke("recent:add", folderPath),
    clear: (): Promise<{ status: string }> =>
      ipcRenderer.invoke("recent:clear"),
  },

  // ── Phase 4: Menu Event Listeners ──
  onMenuEvent: (event: string, callback: (...args: any[]) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ...args: any[]) => callback(...args);
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
});

// Type declarations: canonical source is shared/electron-api.d.ts
// Frontend uses frontend/src/electron.d.ts (global ambient declarations)
// Both should be kept in sync with the API exposed above.
