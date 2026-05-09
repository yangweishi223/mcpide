/**
 * MCP Task Bridge — Native Menu
 * ==============================
 * Defines the application menu bar with keyboard shortcuts.
 */

import { app, Menu, BrowserWindow, dialog, shell, MenuItemConstructorOptions } from "electron";

const isMac = process.platform === "darwin";

export function buildAppMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    // ── App menu (macOS only) ──
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" as const },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const },
            ],
          },
        ]
      : []),

    // ── File ──
    {
      label: "文件",
      submenu: [
        {
          label: "打开文件夹...",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            const win = BrowserWindow.getFocusedWindow();
            if (!win) return;
            const result = await dialog.showOpenDialog(win, {
              properties: ["openDirectory"],
            });
            if (!result.canceled && result.filePaths.length > 0) {
              win.webContents.send("menu:openFolder", result.filePaths[0]);
            }
          },
        },
        { type: "separator" },
        {
          label: "保存",
          accelerator: "CmdOrCtrl+S",
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            win?.webContents.send("menu:save");
          },
        },
        { type: "separator" },
        {
          label: "设置",
          accelerator: "CmdOrCtrl+,",
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            win?.webContents.send("menu:settings");
          },
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },

    // ── Edit ──
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" },
      ],
    },

    // ── View ──
    {
      label: "视图",
      submenu: [
        { role: "reload", label: "重新加载" },
        { role: "forceReload", label: "强制重新加载" },
        { role: "toggleDevTools", label: "开发者工具" },
        { type: "separator" },
        { role: "resetZoom", label: "重置缩放" },
        { role: "zoomIn", label: "放大" },
        { role: "zoomOut", label: "缩小" },
        { type: "separator" },
        { role: "togglefullscreen", label: "全屏" },
        { type: "separator" },
        {
          label: "切换终端",
          accelerator: "Ctrl+`",
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            win?.webContents.send("menu:toggleTerminal");
          },
        },
        {
          label: "切换侧边栏",
          accelerator: "CmdOrCtrl+B",
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            win?.webContents.send("menu:toggleSidebar");
          },
        },
      ],
    },

    // ── Terminal ──
    {
      label: "终端",
      submenu: [
        {
          label: "新建终端",
          accelerator: "CmdOrCtrl+Shift+`",
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            win?.webContents.send("menu:newTerminal");
          },
        },
      ],
    },

    // ── Help ──
    {
      label: "帮助",
      submenu: [
        {
          label: "关于 MCP Task Bridge",
          click: async () => {
            await dialog.showMessageBox({
              type: "info",
              title: "MCP Task Bridge",
              message: "MCP Task Bridge Desktop IDE",
              detail: `版本: ${app.getVersion()}\nElectron: ${process.versions.electron}\nNode.js: ${process.versions.node}\nChromium: ${process.versions.chrome}`,
            });
          },
        },
        { type: "separator" },
        {
          label: "GitHub 仓库",
          click: () => {
            shell.openExternal("https://github.com/mcp-task-bridge");
          },
        },
        {
          label: "报告问题",
          click: () => {
            shell.openExternal("https://github.com/mcp-task-bridge/issues");
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
