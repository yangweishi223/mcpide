/**

 * Terminal IPC Handlers — Electron Main Process

 * ===============================================

 * Manages pseudo-terminal instances via node-pty.

 * Each terminal gets a unique ID and communicates via IPC.

 *

 * NOTE: node-pty is an optional dependency. If not installed,

 * terminal functionality will be gracefully disabled.

 */



import { ipcMain, BrowserWindow } from "electron";

import path from "node:path";

import os from "node:os";



// Dynamic import for node-pty (optional dependency)

let pty: typeof import("node-pty") | null = null;

try {

  pty = require("node-pty");

} catch {

  console.warn("[Terminal] node-pty not available. Terminal functionality disabled.");

}



interface TerminalInstance {

  id: string;

  proc: import("node-pty").IPty;

  cwd: string;

  webContentsId: number;

}



const terminals = new Map<string, TerminalInstance>();

let nextId = 1;



function getDefaultShell(): string {

  if (process.platform === "win32") {

    return process.env.COMSPEC || "cmd.exe";

  }

  return process.env.SHELL || "/bin/bash";

}



function getShellArgs(): string[] {

  if (process.platform === "win32") {

    // Use PowerShell if available

    return [];

  }

  return ["--login"];

}



/**

 * Register all terminal IPC handlers.

 * Call this once in main.ts during app initialization.

 */

export function registerTerminalIPC(): void {

  /** Check if terminal is available */

  ipcMain.handle("terminal:available", () => {

    return pty !== null;

  });



  /** Create a new terminal instance */

  ipcMain.handle("terminal:create", (event, options?: { cwd?: string; shell?: string; cols?: number; rows?: number }) => {

    if (!pty) {

      throw new Error("node-pty is not installed. Run: npm install node-pty");

    }



    const id = `term-${nextId++}`;

    const cwd = options?.cwd || os.homedir();

    const shell = options?.shell || getDefaultShell();

    const cols = options?.cols || 80;

    const rows = options?.rows || 24;

    const senderWebContentsId = event.sender.id;



    const proc = pty.spawn(shell, getShellArgs(), {

      name: "xterm-256color",

      cols,

      rows,

      cwd,

      env: { ...process.env } as Record<string, string>,

    });



    terminals.set(id, { id, proc, cwd, webContentsId: senderWebContentsId });



    // Forward terminal output to the specific renderer that created this terminal

    proc.onData((data) => {

      const allWindows = BrowserWindow.getAllWindows();

      const targetWin = allWindows.find(w => !w.isDestroyed() && w.webContents.id === senderWebContentsId);

      if (targetWin && !targetWin.isDestroyed()) {

        targetWin.webContents.send("terminal:data", id, data);

      }

    });



    proc.onExit(({ exitCode }) => {

      terminals.delete(id);

      const allWindows = BrowserWindow.getAllWindows();

      const targetWin = allWindows.find(w => !w.isDestroyed() && w.webContents.id === senderWebContentsId);

      if (targetWin && !targetWin.isDestroyed()) {

        targetWin.webContents.send("terminal:exit", id, exitCode);

      }

    });



    console.log(`[Terminal] Created ${id}: shell=${shell}, cwd=${cwd}`);

    return { id, shell, cwd };

  });



  /** Write data to terminal */

  ipcMain.handle("terminal:write", (_event, id: string, data: string) => {

    const term = terminals.get(id);

    if (!term) throw new Error(`Terminal ${id} not found`);

    term.proc.write(data);

  });



  /** Resize terminal */

  ipcMain.handle("terminal:resize", (_event, id: string, cols: number, rows: number) => {

    const term = terminals.get(id);

    if (!term) throw new Error(`Terminal ${id} not found`);

    term.proc.resize(cols, rows);

  });



  /** Destroy a terminal */

  ipcMain.handle("terminal:destroy", (_event, id: string) => {

    const term = terminals.get(id);

    if (!term) return;

    term.proc.kill();

    terminals.delete(id);

    console.log(`[Terminal] Destroyed ${id}`);

  });



  /** List active terminals */

  ipcMain.handle("terminal:list", () => {

    return Array.from(terminals.values()).map((t) => ({

      id: t.id,

      cwd: t.cwd,

    }));

  });

}



/** Kill all terminals (called on app exit) */

export function destroyAllTerminals(): void {

  for (const [id, term] of terminals) {

    try {

      term.proc.kill();

    } catch {}

    terminals.delete(id);

  }

}

