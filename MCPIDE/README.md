# MCP Task Bridge

把 Cursor Agent 的 AI 能力"服务化"——激活一次 Cursor 会话，之后所有任务通过 MCP 通道投递、处理、回传，对话尽量保持不中断。

**Electron 桌面应用**，集成本地文件系统直连、多标签终端、Python 后端自管理、原生菜单和系统托盘，提供完整的 IDE 体验。

---

## 快速启动

### 环境要求
- **Node.js** 18+
- **Python** 3.10+（会自动检测 python/python3/py）
- **Cursor**（Agent / Composer 模式，已启用 MCP）

### 安装

```bash
# 克隆项目
git clone <repo-url> MCPIDE
cd MCPIDE

# 安装 Node.js 依赖（含 Electron、前端依赖）
npm install

# 安装 Python 依赖（Electron 启动时也会自动安装）
pip install -r requirements.txt
```

### 开发模式

```bash
# 方式一：一键热重载（推荐）
npm run dev:hot

# 方式二：分步启动
npm run dev:frontend   # 启动 Vite dev server (localhost:5173)
npm run dev:electron   # 启动 Electron（自动启动 Python 后端）
```

### 构建

```bash
npm run build:frontend     # 构建前端（Vite → frontend/dist/）
npm run compile:electron   # 编译 Electron TypeScript（→ electron-dist/）
npm run build:win          # 打包 Windows NSIS 安装包
npm run build:mac          # 打包 macOS DMG
npm run build:linux        # 打包 Linux AppImage + deb
npm run build:dir          # 打包为目录（调试用）
```

### 连接 Cursor

启动后在 Cursor 中打开本项目，确认 `.cursor/mcp.json` 已加载 `task-bridge`，再在 Agent / Composer 中粘贴 `ACTIVATION_PROMPT.md` 中的提示词即可。Cursor Agent 将通过 MCP 通道自动收发任务。

| 入口 | 说明 |
|------|------|
| Electron 窗口 | 主界面（自动启动 Python 后端） |
| http://localhost:8765/docs | FastAPI Swagger API 文档 |
| MCP SSE `/mcp/sse` | Cursor MCP 连接端点 |

**Cursor 项目级 MCP 配置**：
```json
{
  "mcpServers": {
    "task-bridge": {
      "url": "http://127.0.0.1:8765/mcp/sse"
    }
  }
}
```

---

## 使用定位

- **Windows 本机自用**（个人开发环境）
- 不以公开发布为目标，不要求代码签名
- 跨平台打包配置已就绪，可按需启用
---





## 项目文件结构

```
MCPIDE/
├── server.py                   # 入口（import backend.app.main）
├── requirements.txt            # Python 依赖
├── start.bat                   # Windows 一键启动脚本
├── ACTIVATION_PROMPT.md        # Cursor 激活提示词
├── PLAN.md                     # 改造操作日志
├── package.json                # Electron 依赖 + 构建脚本
├── tsconfig.electron.json      # Electron TS 配置（strict: true）
├── electron-builder.yml        # 打包配置
│
├── electron/                   # ── Electron 主进程 ──
│   ├── main.ts                 # 主进程入口（窗口/IPC/CSP）
│   ├── preload.ts              # contextBridge IPC 桥接
│   ├── menu.ts                 # 原生菜单栏（中文）
│   ├── tray.ts                 # 系统托盘
│   ├── ipc/
│   │   ├── fileSystem.ts       # 文件系统 IPC（路径穿越防护）
│   │   └── terminal.ts         # 终端 IPC（node-pty 多终端）
│   └── utils/
│       ├── pythonRunner.ts     # Python 后端管理（检测/安装/重启/日志）
│       ├── windowState.ts      # 窗口状态持久化
│       ├── recentFolders.ts    # 最近文件夹
│       └── autoUpdater.ts      # 自动更新
│
├── shared/                     # ── 跨端共享 ──
│   ├── constants.json          # 忽略目录/扩展名常量
│   └── electron-api.d.ts       # ElectronAPI 类型定义（唯一源）
│
├── backend/                    # ── Python 后端 ──
│   └── app/
│       ├── main.py             # FastAPI 入口 + WS + 日志轮转
│       ├── api/
│       │   ├── tasks.py        # 任务 CRUD + 队列深度限制(429)
│       │   ├── workspaces.py   # 工作区操作（文件树/读写）
│       │   ├── runtime.py      # 健康检查
│       │   └── compat.py       # 旧 API 路径兼容层
│       ├── core/
│       │   ├── queue_manager.py# 任务队列 + 会话状态（MAX_PENDING=100）
│       │   ├── event_hub.py    # WebSocket 事件广播
│       │   └── constants.py    # 从 shared/constants.json 加载
│       ├── adapters/
│       │   └── mcp_adapter.py  # MCP 工具定义（wait_for_task 等）
│       └── models/
│           └── schemas.py      # Pydantic 请求/响应模型
│
├── frontend/                   # ── React 前端 (Vite + TypeScript) ──
│   ├── src/
│   │   ├── App.tsx             # IDE 主布局（Allotment 分栏）
│   │   ├── layout/
│   │   │   ├── ActivityBar.tsx # 左侧图标栏
│   │   │   └── StatusBar.tsx   # 底部状态栏（错误上报）
│   │   ├── modules/
│   │   │   ├── explorer/       # 文件树（原生对话框 + IPC）
│   │   │   ├── editor/         # Monaco 多标签编辑器（Ctrl+S 防抖）
│   │   │   ├── agent/          # 对话面板（Markdown + 图片）
│   │   │   └── terminal/       # xterm.js 多标签终端
│   │   ├── services/
│   │   │   ├── api.ts          # REST 客户端
│   │   │   ├── ws.ts           # WebSocket（自动重连 + 指数退避）
│   │   │   └── ipc.ts          # Electron IPC 封装
│   │   └── store/
│   │       └── useStore.ts     # Zustand 全局状态
│   └── dist/                   # 构建产物
│
├── build/                      # 打包资源（图标等）
├── logs/                       # 运行时日志（.gitignore）
├── .cursor/
│   └── mcp.json                # Cursor 项目级 MCP 配置
└── .vscode/
    └── mcp.json                # 旧 VS Code 配置（兼容保留）
```





---





## 系统架构

```
Electron 桌面应用                 FastAPI 后端 (:8765)          Cursor Agent
  │                                   │                              │
  │── IPC (contextBridge) ──────> 本地文件系统                       │
  │── IPC (node-pty) ───────────> 本地终端                          │
  │── HTTP /api/* ──────────────> 任务/工作区/运行时 API            │
  │── WS /ws ───────────────────> 实时事件推送(健康/任务状态)       │
  │                                   │                              │
  │                                   │<── MCP SSE /mcp/sse ────────│
  │                                   │    wait_for_task ──────────>│
  │                                   │<── submit_result ───────────│
  │                                   │<── heartbeat ───────────────│
```

### 数据流
1. 用户在 Electron 界面发送任务 → `POST /api/tasks` → 入队 `QueueManager`
2. Cursor Agent 调用 `wait_for_task` 取任务 → 处理 → `submit_result` 回传
3. 前端通过 WebSocket 实时接收结果推送（HTTP 轮询 30s 作为备用）





---

## 核心功能

### 1. 本地文件系统（Electron IPC 直连）

通过 Electron `contextBridge` 暴露安全的文件系统 API，前端不经过 HTTP，直接通过 IPC 操作本地文件：

- **原生对话框**：系统级文件夹选择器（`dialog.showOpenDialog`），告别手输路径
- **递归文件树**：自动构建完整目录结构，支持二进制文件检测、智能目录过滤（跳过 `node_modules`、`.git`、`__pycache__` 等）
- **文件读写**：直接读写本地磁盘文件，无需上传/下载
- **路径安全**：统一的 `isPathSafe()` 防护，阻止路径穿越攻击（`../` 等）
- **Ctrl+S 保存**：200ms 防抖，避免频繁写盘

过滤规则通过 `shared/constants.json` 在 Python 后端和 Electron 前端之间共享，确保两端行为一致。

### 2. 终端（node-pty + xterm.js）

内置真实终端，不是模拟：

- **多标签**：新建/关闭/切换终端标签
- **自适应 Shell**：Windows 自动选择 PowerShell → CMD，Unix 选择 zsh → bash → sh
- **IPC 双向流**：键盘输入通过 `terminal:write` 发送到 node-pty，终端输出通过 `terminal:data` 回传到 xterm.js
- **自动 Resize**：`ResizeObserver` 监听容器大小变化，实时同步 pty 行列数
- **安全隔离**：终端输出绑定创建者 `webContents`，防止多窗口串台

### 3. Python 后端自管理

Electron 启动时自动管理 Python FastAPI 后端的完整生命周期：

- **Python 检测**：自动搜索 `python`/`python3`/`py` 命令
- **依赖安装**：检测到 `requirements.txt` 后自动 `pip install`
- **进程管理**：`spawn` 子进程运行 `server.py`
- **健康检查**：每 10 秒轮询 `/health` 端点
- **崩溃重启**：进程异常退出后自动重启，最多 3 次
- **优雅关闭**：`SIGTERM` → 等待 5 秒 → `SIGKILL`
- **日志落盘**：Python 端 `RotatingFileHandler`（5MB × 3 备份 → `logs/backend.log`），Electron 端 `fs.WriteStream`（5MB 轮转 → `logs/electron.log`）

### 4. 桌面增强

- **原生菜单栏**：文件/编辑/视图/终端/帮助五大菜单，全中文标签，快捷键齐全（Ctrl+O 打开、Ctrl+S 保存、Ctrl+\` 切换终端…）
- **窗口持久化**：记住上次关闭时的位置、大小、是否最大化，下次启动自动恢复；多显示器场景会验证窗口是否在可见屏幕范围内
- **最近文件夹**：记忆最近 10 个打开过的项目，同时注册到 OS 级 Recent Documents
- **系统托盘**：最小化到托盘后台运行，右键菜单支持显示窗口/重启后端/退出
- **CSP 安全头**：限制 `script-src` 和 `connect-src` 来源，防止 XSS
- **自动更新**：`electron-updater` 框架就绪（仅生产模式启用）

### 5. 对话面板（Agent）

- **任务投递**：输入文本 → `POST /api/tasks` → 入队等待 Cursor Agent 处理
- **实时结果**：通过 WebSocket 实时接收处理结果推送
- **Markdown 渲染**：支持代码块语法高亮
- **图片上传**：`Ctrl+V` 粘贴剪贴板图片 / 点击按钮选择文件 / 发送前缩略图预览
- **workspace_path 传递**：任务自动携带当前工作区路径，Cursor Agent 无需手动切换目录

### 6. Monaco 编辑器

- **多标签**：同时打开多个文件，标签可切换/关闭
- **语法高亮**：自动识别文件类型
- **二进制检测**：二进制文件显示友好提示（类型 + 大小），不加载到编辑器
- **Ctrl+S 防抖保存**：200ms 去抖后通过 IPC 直写本地文件

### 7. WebSocket 实时通信

- **健康推送**：后端每 5 秒广播健康状态（CPU/内存/队列深度）
- **任务事件**：任务提交/完成/失败实时推送
- **断线重连**：指数退避自动重连（1s → 2s → 4s → … → 30s 上限）
- **HTTP 备用**：WebSocket 断开时，HTTP 轮询（30s 间隔）作为降级方案

### 8. 安全 & 健壮性

- **路径穿越防护**：所有文件操作经过 `isPathSafe()` 校验
- **队列深度限制**：`MAX_PENDING = 100`，超限返回 HTTP 429
- **错误上报**：前端统一错误收集 → StatusBar 显示最近错误
- **TypeScript strict**：Electron + Frontend 双端开启严格模式
- **类型安全**：`shared/electron-api.d.ts` 作为 ElectronAPI 唯一类型源





---





## API 路径

| 路径 | 方法 | 说明 |
|------|------|------|
| `/api/tasks` | POST | 投递任务 |
| `/api/tasks/{id}` | GET | 查询结果 |
| `/api/tasks` | GET | 任务列表 |
| `/api/workspaces/open` | POST | 设置工作区 |
| `/api/workspaces/current` | GET | 获取当前工作区 |
| `/api/workspaces/tree` | GET | 文件树 |
| `/api/workspaces/file` | GET | 读取文件 |
| `/api/workspaces/file/save` | POST | 保存文件 |
| `/api/runtime/health` | GET | 健康检查 |
| `/ws` | WS | WebSocket 实时事件 |
| `/mcp/sse` | SSE | MCP Cursor 连接端点 |

旧路径（`/task`、`/result/{id}` 等）通过兼容层永久保留。





---





## MCP 工具

MCP（Model Context Protocol）是 Cursor 与本应用通信的协议。通过 SSE 端点 `/mcp/sse` 连接后，Cursor Agent 可调用以下工具：

| 工具 | 参数 | 功能 |
|------|------|------|
| `wait_for_task` | `timeout: int = 120` | 长轮询从队列取任务，超时返回空 |
| `submit_result` | `task_id, result` | 提交任务处理结果，触发 WebSocket 推送 |
| `peek_queue` | — | 查看队列状态（待处理/已分配/活跃会话数） |
| `heartbeat` | `status: str` | 上报会话存活状态，维持连接 |

### 工作流

```
用户在 IDE 输入任务
    ↓
POST /api/tasks → QueueManager 入队
    ↓
Cursor Agent 调用 wait_for_task → 取到任务
    ↓
Cursor Agent 处理（可调用内置工具：读写文件、运行命令等）
    ↓
Cursor Agent 调用 submit_result → 结果入库
    ↓
WebSocket 推送 → IDE 实时显示结果
```





---





## 技术栈

| 层 | 技术 | 版本 |
|----|------|------|
| 桌面壳 | Electron + TypeScript (strict) | 31.x |
| 前端框架 | React + TypeScript | 19.x |
| 构建工具 | Vite | 7.x |
| 编辑器 | Monaco Editor | latest |
| 状态管理 | Zustand | 5.x |
| 布局分栏 | Allotment | latest |
| 终端前端 | xterm.js + @xterm/addon-fit | latest |
| 终端后端 | node-pty | 1.x |
| 后端框架 | Python FastAPI + Uvicorn | 0.100+ |
| MCP 协议 | FastMCP (SSE) | latest |
| 通信 | IPC + REST + WebSocket + MCP SSE | — |
| 打包 | electron-builder | 24.x |
| 更新 | electron-updater | 6.x |

---

## 开发状态

### 已完成（Phase 1-7）
- [x] **Electron 桌面壳**：窗口管理、IPC 注册、CSP 安全头、窗口状态持久化
- [x] **本地文件系统**：原生对话框、递归文件树、文件读写、路径穿越防护
- [x] **多标签终端**：node-pty + xterm.js、多标签 UI、自适应 Shell、auto-resize
- [x] **Python 后端管理**：自动检测/安装/启动/重启/健康检查/优雅关闭
- [x] **原生菜单**：文件/编辑/视图/终端/帮助，全中文 + 快捷键
- [x] **系统托盘**：最小化后台、右键菜单
- [x] **最近文件夹**：记忆 10 个 + OS 级 Recent Documents
- [x] **Monaco 编辑器**：多标签、语法高亮、二进制检测、Ctrl+S 防抖保存
- [x] **对话面板**：任务投递、Markdown 渲染、图片上传
- [x] **WebSocket 实时通信**：健康推送(5s)、任务事件、指数退避重连
- [x] **架构审查**：17 项问题识别 + 修复（路径安全/队列限制/CSP/错误上报/共享常量…）
- [x] **日志落盘**：Python RotatingFileHandler + Electron WriteStream，5MB 轮转
- [x] **TypeScript strict**：Electron + Frontend 双端严格模式
- [x] **类型安全**：`shared/electron-api.d.ts` 唯一类型源
- [x] **打包配置**：Windows NSIS / macOS DMG / Linux AppImage + deb

### 后续可选优化
- [ ] SQLite 持久化（任务历史不丢失）
- [ ] 任务状态机完善 (queued → assigned → done/failed/canceled)
- [ ] Diff 视图（Agent 变更对比）
- [ ] 命令面板 (Ctrl+Shift+P)
- [ ] 文件搜索 (Ctrl+P)
- [ ] Git 状态集成
- [ ] 应用图标精修



