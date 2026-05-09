/**
 * MCP Task Bridge — Electron Main Process
 * ========================================
 * Creates the application window, manages lifecycle,
 * and spawns the Python backend server.
 */

import { app, BrowserWindow, shell, ipcMain } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PythonRunner } from "./utils/pythonRunner.js";
import { registerFileSystemIPC } from "./ipc/fileSystem.js";
import { registerTerminalIPC, destroyAllTerminals } from "./ipc/terminal.js";
import { buildAppMenu } from "./menu.js";
import { getWindowState, shouldMaximize, trackWindowState } from "./utils/windowState.js";
import { addRecentFolder, getRecentFolders, clearRecentFolders } from "./utils/recentFolders.js";
import { createTray, destroyTray } from "./tray.js";
import { initAutoUpdater } from "./utils/autoUpdater.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Paths — compiled JS lives in electron-dist/, source TS in electron/
const PRELOAD_PATH = path.join(__dirname, "..", "electron", "preload.cjs");
const FRONTEND_DIST = path.join(__dirname, "..", "frontend", "dist");
const PROJECT_ROOT = path.join(__dirname, "..");

let mainWindow: BrowserWindow | null = null;
let pythonRunner: PythonRunner | null = null;

// Determine if running in dev mode
const isDev = process.env.NODE_ENV === "development" || !!process.env.VITE_DEV_SERVER_URL;

function createWindow(): void {
  const savedState = getWindowState();

  mainWindow = new BrowserWindow({
    ...savedState,
    minWidth: 800,
    minHeight: 600,
    title: "MCP Task Bridge",
    icon: path.join(PROJECT_ROOT, "build", "icon.png"),
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    // VS Code style window
    backgroundColor: "#1e1e1e",
    show: false, // wait until ready-to-show
  });

  // Restore maximized state
  if (shouldMaximize()) {
    mainWindow.maximize();
  }

  // Track window state for persistence
  trackWindowState(mainWindow);

  // Show window once ready (avoids white flash)
  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Content Security Policy — restrict script/style/connect sources
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self';"
          + " script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:;"
          + " style-src 'self' 'unsafe-inline';"
          + " connect-src 'self' ws://127.0.0.1:8765 http://127.0.0.1:8765 https://cdn.jsdelivr.net;"
          + " img-src 'self' data: blob:;"
          + " font-src 'self' data: https://cdn.jsdelivr.net;"
          + " worker-src 'self' blob:;",
        ],
      },
    });
  });

  // Load content
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    // Dev mode: load from Vite dev server
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    // Production: load built files
    mainWindow.loadFile(path.join(FRONTEND_DIST, "index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ── IPC: Backend Management ──

ipcMain.handle("backend:status", () => {
  return {
    running: pythonRunner?.isRunning() ?? false,
    port: 8765,
    pid: pythonRunner?.getPid() ?? null,
  };
});

ipcMain.handle("backend:restart", async () => {
  await pythonRunner?.stop();
  await pythonRunner?.start();
  return { success: true };
});

// ── IPC: Recent Folders ──

ipcMain.handle("recent:list", () => {
  return getRecentFolders();
});

ipcMain.handle("recent:add", (_event, folderPath: string) => {
  addRecentFolder(folderPath);
  return { status: "ok" };
});

ipcMain.handle("recent:clear", () => {
  clearRecentFolders();
  return { status: "ok" };
});

// ── App Startup ──

async function startApp(): Promise<void> {
  // 0. Build native menu
  buildAppMenu();

  // 1. Register IPC handlers
  registerFileSystemIPC();
  registerTerminalIPC();

  // 2. Start Python backend
  pythonRunner = new PythonRunner({
    projectRoot: PROJECT_ROOT,
    port: 8765,
  });

  try {
    await pythonRunner.start();
    console.log("[Electron] Python backend started on port 8765");
  } catch (err) {
    console.error("[Electron] Failed to start Python backend:", err);
    // Continue anyway — user can start manually
  }

  // 3. Create window
  createWindow();

  // 4. Create system tray
  createTray(() => mainWindow);

  // 5. Auto-updater (production only)
  if (!isDev) {
    initAutoUpdater(() => mainWindow);
  }
}

// ── Graceful Cleanup ──

let isCleaningUp = false;

async function gracefulCleanup(): Promise<void> {
  if (isCleaningUp) return;
  isCleaningUp = true;

  console.log("[Electron] Starting graceful cleanup...");

  destroyAllTerminals();
  console.log("[Electron] Terminals destroyed.");

  destroyTray();

  if (pythonRunner) {
    try {
      await pythonRunner.stop();
      console.log("[Electron] Python backend stopped.");
    } catch (err) {
      console.error("[Electron] Failed to stop Python backend:", err);
    }
  }

  console.log("[Electron] Cleanup complete.");
}

// App lifecycle
app.on("ready", startApp);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", (e) => {
  if (isCleaningUp) return;
  e.preventDefault();

  const forceExitTimer = setTimeout(() => {
    console.warn("[Electron] Cleanup timed out, forcing exit.");
    app.exit(1);
  }, 8000);

  gracefulCleanup().finally(() => {
    clearTimeout(forceExitTimer);
    app.exit(0);
  });
});
