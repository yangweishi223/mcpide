/**
 * MCP Task Bridge — Window State Manager
 * ========================================
 * Persists and restores window size, position, and maximized state.
 * Uses a simple JSON file instead of electron-store for zero dependencies.
 */

import { app, BrowserWindow, screen } from "electron";
import fs from "node:fs";
import path from "node:path";

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

const STATE_FILE = path.join(app.getPath("userData"), "window-state.json");

function loadState(): WindowState {
  const defaults: WindowState = { width: 1400, height: 900, isMaximized: false };
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
      return { ...defaults, ...data };
    }
  } catch {
    // Corrupted file — use defaults
  }
  return defaults;
}

function saveState(state: WindowState): void {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
  } catch {
    // Silently ignore write failures
  }
}

/** Validate that the window is visible on at least one display */
function isVisibleOnScreen(state: WindowState): boolean {
  if (state.x === undefined || state.y === undefined) return false;
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const { x, y, width, height } = display.bounds;
    return (
      state.x! >= x - 100 &&
      state.y! >= y - 100 &&
      state.x! < x + width + 100 &&
      state.y! < y + height + 100
    );
  });
}

/**
 * Get saved window state for BrowserWindow constructor options.
 */
export function getWindowState(): { x?: number; y?: number; width: number; height: number } {
  const state = loadState();
  if (isVisibleOnScreen(state)) {
    return { x: state.x, y: state.y, width: state.width, height: state.height };
  }
  return { width: state.width, height: state.height };
}

/**
 * Whether the window should be maximized on startup.
 */
export function shouldMaximize(): boolean {
  return loadState().isMaximized;
}

/**
 * Track window state changes and persist on close.
 */
export function trackWindowState(win: BrowserWindow): void {
  let currentState: WindowState = loadState();

  const updateBounds = () => {
    if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) {
      const bounds = win.getBounds();
      currentState.x = bounds.x;
      currentState.y = bounds.y;
      currentState.width = bounds.width;
      currentState.height = bounds.height;
    }
  };

  win.on("resize", updateBounds);
  win.on("move", updateBounds);
  win.on("maximize", () => { currentState.isMaximized = true; });
  win.on("unmaximize", () => { currentState.isMaximized = false; });

  win.on("close", () => {
    currentState.isMaximized = win.isMaximized();
    saveState(currentState);
  });
}
