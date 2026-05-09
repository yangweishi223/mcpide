/**
 * MCP Task Bridge — Auto Updater
 * ================================
 * Checks for updates and notifies the user.
 * Uses electron-updater with generic provider.
 */

import { BrowserWindow, dialog } from "electron";

let autoUpdater: any = null;

/**
 * Initialize auto-updater.
 * Wrapped in try/catch because electron-updater may not be available in dev mode.
 */
export function initAutoUpdater(getMainWindow: () => BrowserWindow | null): void {
  try {
    // Dynamic import — electron-updater may not exist in dev
    const { autoUpdater: updater } = require("electron-updater");
    autoUpdater = updater;
  } catch {
    console.log("[AutoUpdater] electron-updater not available, skipping");
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", async (info: any) => {
    const win = getMainWindow();
    if (!win) return;

    const result = await dialog.showMessageBox(win, {
      type: "info",
      title: "发现新版本",
      message: `发现新版本 v${info.version}`,
      detail: "是否现在下载更新？",
      buttons: ["立即下载", "稍后提醒"],
      defaultId: 0,
    });

    if (result.response === 0) {
      autoUpdater.downloadUpdate();
    }
  });

  autoUpdater.on("update-downloaded", async () => {
    const win = getMainWindow();
    if (!win) return;

    const result = await dialog.showMessageBox(win, {
      type: "info",
      title: "更新已下载",
      message: "更新已下载完成",
      detail: "是否现在重启应用以完成安装？",
      buttons: ["立即重启", "稍后"],
      defaultId: 0,
    });

    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on("error", (err: Error) => {
    console.error("[AutoUpdater] Error:", err.message);
  });

  // Check for updates after a short delay
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {
      // Silently ignore — no update server configured yet
    });
  }, 5000);
}

/**
 * Manually trigger an update check.
 */
export function checkForUpdates(): void {
  if (!autoUpdater) {
    dialog.showMessageBox({
      type: "info",
      title: "自动更新",
      message: "自动更新功能尚未配置",
    });
    return;
  }
  autoUpdater.checkForUpdates();
}
