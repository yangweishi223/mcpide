/**
 * MCP Task Bridge — System Tray
 * ===============================
 * Provides a system tray icon with quick actions.
 */

import { app, Tray, Menu, BrowserWindow, nativeImage } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.join(__dirname, "..");

let tray: Tray | null = null;

export function createTray(getMainWindow: () => BrowserWindow | null): void {
  // Try to load icon, fallback to empty image
  let icon: Electron.NativeImage;
  const iconPath = path.join(PROJECT_ROOT, "build", "icon.png");
  try {
    icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) {
      // Create a simple 16x16 icon as fallback
      icon = nativeImage.createEmpty();
    }
  } catch {
    icon = nativeImage.createEmpty();
  }

  // Resize for tray (16x16 on most platforms)
  if (!icon.isEmpty()) {
    icon = icon.resize({ width: 16, height: 16 });
  }

  tray = new Tray(icon);
  tray.setToolTip("MCP Task Bridge");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "显示窗口",
      click: () => {
        const win = getMainWindow();
        if (win) {
          win.show();
          win.focus();
        }
      },
    },
    {
      label: "重启后端",
      click: () => {
        const win = getMainWindow();
        win?.webContents.send("menu:restartBackend");
      },
    },
    { type: "separator" },
    {
      label: "退出",
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on("double-click", () => {
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

export function destroyTray(): void {
  tray?.destroy();
  tray = null;
}
