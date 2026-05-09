# MCP Task Bridge — 项目计划与架构文档

> 记录项目目标、架构设计、已完成阶段、后续规划。

---

## 一、项目概述

将浏览器 Web IDE 改造为 **Electron 桌面应用**，通过 IPC 直连本地文件系统和终端，自动管理 Python FastAPI 后端生命周期，通过 MCP 协议与 VS Code Copilot 双向通信。

**当前状态**：核心改造全部完成（Phase 1-7），编译无错误，可运行。

**使用定位**：Windows 本机自用，不做公开发布。

---

## 二、系统架构

### 整体架构

```
┌─────────────────────────────────────────────────────────┐
│                    Electron 主进程                        │
│  ┌──────────┐  ┌───────────┐  ┌──────────────────────┐  │
│  │ main.ts  │  │ menu.ts   │  │ utils/               │  │
│  │ 窗口/IPC │  │ 原生菜单  │  │ pythonRunner(后端管理)│  │
│  │ CSP 安全 │  │ 快捷键    │  │ windowState(持久化)   │  │
│  └────┬─────┘  └───────────┘  │ recentFolders        │  │
│       │                       │ autoUpdater          │  │
│  ┌────┴──────────────────┐    └──────────────────────┘  │
│  │ ipc/                  │                               │
│  │ fileSystem.ts ─ 文件系统(路径安全)                    │
│  │ terminal.ts ── 终端管理(node-pty)                     │
│  └────┬──────────────────┘                               │
│       │ contextBridge (preload.ts)                       │
├───────┼──────────────────────────────────────────────────┤
│       ▼                                                  │
│  ┌─────────────────────────────────────────────────┐     │
│  │              渲染进程 (React 19)                 │     │
│  │  Explorer ── Monaco Editor ── Agent Panel       │     │
│  │  TerminalPanel (xterm.js) ── StatusBar          │     │
│  │  services/api.ts ── services/ws.ts              │     │
│  │  store/useStore.ts (Zustand)                    │     │
│  └────────┬──────────────────────────┬─────────────┘     │
│           │ HTTP/WS                  │ IPC                │
└───────────┼──────────────────────────┼───────────────────┘
            ▼                          ▼
┌───────────────────────┐    ┌──────────────────┐
│  Python FastAPI 后端   │    │  本地文件系统     │
│  :8765                │    │  本地终端 (pty)   │
│  任务队列 + MCP SSE   │    └──────────────────┘
│  WebSocket 事件广播    │
└───────────┬───────────┘
            │ MCP SSE (/mcp/sse)
            ▼
┌───────────────────────┐
│  VS Code Copilot      │
│  wait_for_task        │
│  submit_result        │
│  heartbeat            │
└───────────────────────┘
```

### 通信机制

| 通道 | 方向 | 用途 |
|------|------|------|
| IPC (contextBridge) | 渲染 ↔ 主进程 | 文件系统操作、终端数据、菜单事件 |
| HTTP REST | 渲染 → 后端 | 任务投递、工作区管理、文件操作 |
| WebSocket | 后端 → 渲染 | 健康状态推送(5s)、任务事件实时通知 |
| MCP SSE | 后端 ↔ Copilot | 任务分发 + 结果回传 |

### 安全层

- **路径穿越防护**：`isPathSafe()` 统一校验所有文件操作
- **CSP 响应头**：限制 `script-src` 和 `connect-src`
- **队列深度限制**：`MAX_PENDING = 100`，超限 HTTP 429
- **contextBridge 隔离**：渲染进程无法直接访问 Node.js API

### 数据流

```
用户输入任务 → POST /api/tasks → QueueManager 入队
                                      ↓
Copilot wait_for_task ← 长轮询取任务 ← 队列
                                      ↓
Copilot 处理 → submit_result → 结果入库
                                      ↓
                        WebSocket 广播 → IDE 实时显示
```

---

## 三、已完成阶段总览

| 阶段 | 主题 | 状态 |
|------|------|------|
| Phase 1 | Electron 基础壳 + Python 后端自启动 | ✅ |
| Phase 2 | 文件系统 IPC 直连 | ✅ |
| Phase 3 | 终端集成 (node-pty + xterm.js) | ✅ |
| Phase 4 | 桌面增强 (菜单/托盘/持久化/更新) | ✅ |
| Phase 5 | 打包交付配置 | ✅ |
| Phase 6 | 纯桌面化改造 (删除 Web 模式) | ✅ |
| Phase 7 | 架构审查 + 17 项修复 + 4 项收尾 | ✅ |

### Phase 7 修复明细

| 批次 | 主题 | 修复项 |
|------|------|--------|
| Batch 1 | 安全 & 路由 | 路径穿越防护重构、fs:exists 签名修复、任务 API 路由规范化、workspace_path 传递 |
| Batch 2 | 健壮性 | 终端输出绑定 webContents、队列深度限制(100)、超限 HTTP 429 |
| Batch 3 | 性能 & 安全 | WebSocket 健康推送(5s)、HTTP 轮询降频(30s)、CSP 响应头、统一错误上报 |
| Batch 4 | 工程质量 | 共享常量 JSON、outDir 源码产物分离、Ctrl+S 防抖(200ms)、.gitignore 清理 |
| 补充 | 收尾优化 | strict: true、类型安全统一(shared/electron-api.d.ts)、日志落盘轮转、确认 WS 重连已有 |

### 关键指标

| 指标 | 值 |
|------|------|
| Electron 编译 | 0 errors (strict: true) |
| 前端构建 | 671KB JS, 24KB CSS, 2.8s |
| 架构问题修复 | 17/17 |
| 新增/修改文件 | 30+ |

---

## 四、后续规划

### 高优先级（功能增强）

| 编号 | 功能 | 说明 | 复杂度 |
|------|------|------|--------|
| P1 | SQLite 持久化 | 任务历史不丢失，支持搜索/过滤/翻页 | 中 |
| P2 | 任务状态机 | queued → assigned → done/failed/canceled，超时自动标记 | 低 |
| P3 | Diff 视图 | Agent 修改文件前后对比，Accept/Reject 操作 | 中 |

### 中优先级（IDE 体验）

| 编号 | 功能 | 说明 | 复杂度 |
|------|------|------|--------|
| P4 | 命令面板 | Ctrl+Shift+P，快速执行常用操作 | 中 |
| P5 | 文件搜索 | Ctrl+P，模糊匹配文件名快速打开 | 低 |
| P6 | 全局文本搜索 | Ctrl+Shift+F，跨文件内容搜索 | 中 |
| P7 | Git 状态集成 | 文件树标记 modified/untracked，状态栏显示分支名 | 高 |

### 低优先级（锦上添花）

| 编号 | 功能 | 说明 | 复杂度 |
|------|------|------|--------|
| P8 | Monaco 语言补全 | TypeScript/Python 的基础补全 | 高 |
| P9 | 主题切换 | 亮色/暗色主题 | 低 |
| P10 | 应用图标精修 | 替换 Pillow 生成的简易图标 | 低 |
| P11 | 多窗口支持 | 不同项目在独立窗口打开 | 中 |
| P12 | 拖拽排列 | 编辑器标签拖拽排序 | 低 |

---

## 五、技术栈

| 层 | 技术 | 版本 |
|----|------|------|
| 桌面壳 | Electron + TypeScript (strict) | 31.x |
| 前端 | React / Vite / Monaco / Zustand / Allotment | 19 / 7 / - / 5 / - |
| 终端 | xterm.js + node-pty | latest / 1.x |
| 后端 | Python FastAPI + Uvicorn + FastMCP | 3.10+ |
| 打包 | electron-builder + electron-updater | 24.x / 6.x |
| 通信 | IPC + REST + WebSocket + MCP SSE | — |

---

## 六、文件结构

```
MCPIDE/
├── electron/                 # Electron 主进程
│   ├── main.ts               # 入口（窗口/IPC/CSP）
│   ├── preload.ts            # contextBridge 安全桥接
│   ├── menu.ts               # 原生菜单栏
│   ├── tray.ts               # 系统托盘
│   ├── ipc/
│   │   ├── fileSystem.ts     # 文件系统（路径穿越防护）
│   │   └── terminal.ts       # 终端管理（node-pty）
│   └── utils/
│       ├── pythonRunner.ts   # Python 后端生命周期 + 日志
│       ├── windowState.ts    # 窗口状态持久化
│       ├── recentFolders.ts  # 最近文件夹
│       └── autoUpdater.ts    # 自动更新
├── shared/                   # 跨端共享
│   ├── constants.json        # 忽略目录/扩展名
│   └── electron-api.d.ts     # ElectronAPI 唯一类型源
├── backend/app/              # Python FastAPI 后端
│   ├── main.py               # 入口 + WS + 日志轮转
│   ├── api/                  # tasks / workspaces / runtime / compat
│   ├── core/                 # queue_manager / event_hub / constants
│   ├── adapters/             # mcp_adapter
│   └── models/               # schemas
├── frontend/src/             # React 前端
│   ├── modules/              # explorer / editor / agent / terminal
│   ├── services/             # api / ws / ipc
│   ├── store/                # useStore (Zustand)
│   └── layout/               # ActivityBar / StatusBar
├── build/                    # 打包资源（图标）
├── logs/                     # 运行时日志（.gitignore）
├── electron-builder.yml      # 打包配置
├── tsconfig.electron.json    # Electron TS 配置
└── package.json              # 依赖 + 脚本
```

---

## 七、操作日志

### 2026-03-03

- **12:41** — 初始化：创建 PLAN.md，确认项目完整性，选定 Electron 壳方案
- **12:44** — Phase 1：创建 Electron 主进程、preload、pythonRunner、package.json、electron-builder.yml、tsconfig
- **12:48** — Phase 2：创建文件系统 IPC、ipc.ts 客户端，修改 Explorer/EditorArea/api.ts
- **12:55** — Phase 3：创建终端 IPC（node-pty），重写 TerminalPanel（xterm.js 多标签）
- **13:10** — Phase 4：原生菜单、系统托盘、窗口持久化、最近文件夹、自动更新
- **13:15** — Phase 5：完善 electron-builder.yml + 构建脚本
- **13:18** — 构建测试：Electron 0 errors，Frontend 成功
- **23:35** — 需求变更：确认 Windows 本机自用，不做公开发布

### 2026-03-04

- **00:20** — Phase 6：纯桌面版改造，删除所有 Web 模式代码，生成应用图标
- **01:30** — Phase 7：架构审查 17 项修复（安全/健壮性/性能/工程质量 4 批次）
- **10:10** — Phase 7 补充：strict mode、类型安全、日志落盘、确认 WS 重连
- **10:30** — 文档更新：ACTIVATION_PROMPT.md 精简、README.md 扩充、PLAN.md 重构


