/**
 * MCP Task Bridge — Electron Preload Script (CommonJS)
 * Electron preload scripts MUST use CommonJS (require), not ESM (import).
 */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  platform: process.platform,

  // ── Backend Management ──
  getBackendStatus: () => ipcRenderer.invoke("backend:status"),
  restartBackend: () => ipcRenderer.invoke("backend:restart"),

  // ── File System ──
  fs: {
    openFolder: () => ipcRenderer.invoke("fs:openFolder"),
    getTree: (dirPath) => ipcRenderer.invoke("fs:getTree", dirPath),
    readFile: (rootDir, relPath) => ipcRenderer.invoke("fs:readFile", rootDir, relPath),
    saveFile: (rootDir, relPath, content) => ipcRenderer.invoke("fs:saveFile", rootDir, relPath, content),
    createFile: (rootDir, relPath, content) => ipcRenderer.invoke("fs:createFile", rootDir, relPath, content || ""),
    createDir: (rootDir, relPath) => ipcRenderer.invoke("fs:createDir", rootDir, relPath),
    delete: (rootDir, relPath) => ipcRenderer.invoke("fs:delete", rootDir, relPath),
    rename: (rootDir, oldRelPath, newRelPath) => ipcRenderer.invoke("fs:rename", rootDir, oldRelPath, newRelPath),
    exists: (fullPath) => ipcRenderer.invoke("fs:exists", fullPath),
  },

  // ── Terminal ──
  terminal: {
    available: () => ipcRenderer.invoke("terminal:available"),
    create: (options) => ipcRenderer.invoke("terminal:create", options),
    write: (id, data) => ipcRenderer.invoke("terminal:write", id, data),
    resize: (id, cols, rows) => ipcRenderer.invoke("terminal:resize", id, cols, rows),
    destroy: (id) => ipcRenderer.invoke("terminal:destroy", id),
    list: () => ipcRenderer.invoke("terminal:list"),
    onData: (callback) => {
      const handler = (_event, id, data) => callback(id, data);
      ipcRenderer.on("terminal:data", handler);
      return () => ipcRenderer.removeListener("terminal:data", handler);
    },
    onExit: (callback) => {
      const handler = (_event, id, exitCode) => callback(id, exitCode);
      ipcRenderer.on("terminal:exit", handler);
      return () => ipcRenderer.removeListener("terminal:exit", handler);
    },
  },

  // ── Recent Folders ──
  recent: {
    list: () => ipcRenderer.invoke("recent:list"),
    add: (folderPath) => ipcRenderer.invoke("recent:add", folderPath),
    clear: () => ipcRenderer.invoke("recent:clear"),
  },

  // ── Menu Event Listeners ──
  onMenuEvent: (event, callback) => {
    const handler = (_e, ...args) => callback(...args);
    ipcRenderer.on(event, handler);
    return () => ipcRenderer.removeListener(event, handler);
  },
});
