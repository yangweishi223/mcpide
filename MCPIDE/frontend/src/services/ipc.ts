/**
 * Electron IPC Client — Desktop-only file system operations.
 * All file read/write goes through Electron's IPC to Node.js fs.
 */

import type { TreeNode } from "./api";

export const electronFs = {
  openFolder: async (): Promise<string | null> => {
    return window.electronAPI!.fs.openFolder();
  },

  getTree: async (dirPath: string): Promise<{ workspace_path: string; tree: TreeNode[] }> => {
    return window.electronAPI!.fs.getTree(dirPath);
  },

  readFile: async (
    rootDir: string,
    relPath: string,
  ): Promise<{ path: string; content: string; size: number; binary: boolean }> => {
    return window.electronAPI!.fs.readFile(rootDir, relPath);
  },

  saveFile: async (
    rootDir: string,
    relPath: string,
    content: string,
  ): Promise<{ status: string; path: string }> => {
    return window.electronAPI!.fs.saveFile(rootDir, relPath, content);
  },

  createFile: async (
    rootDir: string,
    relPath: string,
    content: string = "",
  ): Promise<{ status: string; path: string }> => {
    return window.electronAPI!.fs.createFile(rootDir, relPath, content);
  },

  createDir: async (
    rootDir: string,
    relPath: string,
  ): Promise<{ status: string; path: string }> => {
    return window.electronAPI!.fs.createDir(rootDir, relPath);
  },

  delete: async (
    rootDir: string,
    relPath: string,
  ): Promise<{ status: string; path: string }> => {
    return window.electronAPI!.fs.delete(rootDir, relPath);
  },

  rename: async (
    rootDir: string,
    oldRelPath: string,
    newRelPath: string,
  ): Promise<{ status: string; oldPath: string; newPath: string }> => {
    return window.electronAPI!.fs.rename(rootDir, oldRelPath, newRelPath);
  },

  exists: async (rootDir: string, relPath: string): Promise<boolean> => {
    return window.electronAPI!.fs.exists(rootDir, relPath);
  },
};

export async function getBackendStatus() {
  return window.electronAPI!.getBackendStatus();
}

export async function restartBackend() {
  return window.electronAPI!.restartBackend();
}

export const electronRecent = {
  list: () => window.electronAPI!.recent.list(),
  add: (folderPath: string) => window.electronAPI!.recent.add(folderPath),
  clear: () => window.electronAPI!.recent.clear(),
};

export function onMenuEvent(event: string, callback: (...args: any[]) => void): () => void {
  return window.electronAPI!.onMenuEvent(event, callback);
}
