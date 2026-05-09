# Claude API 中转代理 — 计划与方案设计

> **独立项目**：本项目参考 MCPIDE 的底层架构思想，但所有代码**完全独立、自包含**，
> 可以将 `claudeAPI/` 文件夹单独拿出来部署和使用，不依赖 MCPIDE 的任何代码。

## 一、项目目标

构建一个 **完全独立的 Anthropic/OpenAI API 兼容中转代理服务**，实现：

1. **Claude Code CLI 接入**：让 Claude Code 通过自定义 `ANTHROPIC_BASE_URL` 连接到我们的服务
2. **OpenAI 兼容**：同时暴露 `/v1/chat/completions` 端点，兼容 OpenAI 生态工具链
3. **多上游路由**：支持转发到 Anthropic API / OpenAI API / 本地模型（Ollama）等
4. **内置任务桥**：项目自带任务队列系统（参考 MCPIDE 架构重写），可让 MCP Agent 处理请求
5. **完全独立**：零外部依赖，单文件夹拿走即用（`pip install -r requirements.txt && python run.py`）
6. **可扩展**：API Key 管理、日志记录、用量统计、限流等增值功能

---

## 二、系统架构

```
外部客户端
├── Claude Code CLI  (ANTHROPIC_BASE_URL=http://localhost:9000)
├── OpenAI SDK       (base_url="http://localhost:9000/v1")
├── LangChain / 其他框架
└── 浏览器 / curl
        │
        ▼
┌──────────────────────────────────────────┐
│         Claude API 中转代理服务            │
│         http://localhost:9000             │
│                                          │
│  ┌────────────────────────────────────┐  │
│  │  路由层                             │  │
│  │  /v1/messages     → Anthropic 兼容  │  │
│  │  /v1/chat/completions → OpenAI 兼容 │  │
│  │  /v1/models       → 模型列表        │  │
│  └───────────┬────────────────────────┘  │
│              │                            │
│  ┌───────────▼────────────────────────┐  │
│  │  处理策略（可配置）                   │  │
│  │                                    │  │
│  │  策略A: 透明代理                    │  │
│  │  → 直接转发到真正的 Anthropic API   │  │
│  │  → 或转发到 OpenAI API             │  │
│  │  → 或转发到本地模型 (Ollama 等)     │  │
│  │                                    │  │
│  │  策略B: 任务桥模式                  │  │
│  │  → 创建 task 入队                  │  │
│  │  → Copilot (MCP) 取走处理          │  │
│  │  → 等待结果返回                    │  │
│  └────────────────────────────────────┘  │
│                                          │
│  ┌────────────────────────────────────┐  │
│  │  增值功能                           │  │
│  │  • API Key 管理                    │  │
│  │  • 请求/响应日志                    │  │
│  │  • Token 用量统计                  │  │
│  │  • 请求缓存                        │  │
│  │  • 限流控制                        │  │
│  └────────────────────────────────────┘  │
└──────────────────────────────────────────┘
```

---

## 三、技术方案

### 3.1 技术栈

| 组件 | 选型 | 说明 |
|------|------|------|
| Web 框架 | FastAPI | 与 MCPIDE 后端一致，复用经验 |
| HTTP 客户端 | httpx | 异步 HTTP，支持流式传输 |
| 配置 | pydantic-settings | 环境变量 + .env 文件 |
| CLI | click / typer | 命令行参数管理 |
| 日志 | logging + RotatingFileHandler | 与 MCPIDE 一致 |
| 数据库 | SQLite | 存储 API Key、用量记录 |

### 3.2 文件结构

```
claudeAPI/
├── plan.md                 # 本文档
├── README.md               # 使用说明
├── requirements.txt        # Python 依赖
├── .env.example            # 配置模板
├── run.py                  # 启动入口
├── app/
│   ├── __init__.py
│   ├── main.py             # FastAPI 应用
│   ├── config.py           # 配置类
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── anthropic.py    # /v1/messages 兼容
│   │   ├── openai.py       # /v1/chat/completions 兼容
│   │   └── models.py       # /v1/models
│   ├── proxy/
│   │   ├── __init__.py
│   │   ├── base.py         # 代理基类
│   │   ├── anthropic.py    # Anthropic API 转发
│   │   ├── openai.py       # OpenAI API 转发
│   │   └── taskbridge.py   # 任务桥模式
│   ├── middleware/
│   │   ├── __init__.py
│   │   ├── auth.py         # API Key 认证
│   │   ├── logging.py      # 请求日志
│   │   └── ratelimit.py    # 限流
│   └── store/
│       ├── __init__.py
│       └── usage.py        # 用量统计
└── tests/
    └── test_proxy.py       # 测试
```

### 3.3 核心接口设计

#### Anthropic 兼容（`/v1/messages`）

```
请求格式:
POST /v1/messages
Headers:
  x-api-key: <your-api-key>
  anthropic-version: 2023-06-01
Body:
{
  "model": "claude-sonnet-4-20250514",
  "max_tokens": 4096,
  "messages": [{"role": "user", "content": "Hello"}],
  "stream": true/false
}

响应格式（非流式）:
{
  "id": "msg_xxx",
  "type": "message",
  "role": "assistant",
  "content": [{"type": "text", "text": "..."}],
  "model": "claude-sonnet-4-20250514",
  "stop_reason": "end_turn",
  "usage": {"input_tokens": 10, "output_tokens": 50}
}

响应格式（流式 SSE）:
event: message_start
data: {"type":"message_start","message":{...}}

event: content_block_delta
data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"..."}}

event: message_stop
data: {"type":"message_stop"}
```

#### OpenAI 兼容（`/v1/chat/completions`）

```
请求格式:
POST /v1/chat/completions
Headers:
  Authorization: Bearer <your-api-key>
Body:
{
  "model": "gpt-4",
  "messages": [{"role": "user", "content": "Hello"}],
  "stream": true/false
}

响应格式（非流式）:
{
  "id": "chatcmpl-xxx",
  "object": "chat.completion",
  "choices": [{"index":0, "message":{"role":"assistant","content":"..."}, "finish_reason":"stop"}],
  "usage": {"prompt_tokens":10, "completion_tokens":50, "total_tokens":60}
}
```

---

## 四、实现计划

### Phase 1：基础代理（MVP）
- [ ] 项目初始化（FastAPI + 配置）
- [ ] Anthropic API 透明代理（非流式）
- [ ] Anthropic API 流式代理（SSE 转发）
- [ ] OpenAI 兼容端点
- [ ] 基础 API Key 认证
- [ ] 启动脚本 + 配置文件

### Phase 2：任务桥集成
- [ ] 任务桥模式路由（请求 → task 入队 → 等待 Copilot 处理）
- [ ] 模式切换（透明代理 / 任务桥 / 混合）
- [ ] 超时与错误处理

### Phase 3：增值功能
- [ ] 请求/响应日志
- [ ] Token 用量统计
- [ ] 多模型路由（Claude / GPT / 本地模型）
- [ ] 请求缓存
- [ ] 限流控制
- [ ] Web 管理面板（可选）

---

## 五、配置设计

```env
# .env 配置文件

# 服务器
PROXY_HOST=127.0.0.1
PROXY_PORT=9000

# 上游 API（真正的 LLM 提供商）
ANTHROPIC_API_KEY=sk-ant-xxx
ANTHROPIC_BASE_URL=https://api.anthropic.com

# OpenAI（可选）
OPENAI_API_KEY=sk-xxx
OPENAI_BASE_URL=https://api.openai.com

# 任务桥（可选，连接 MCPIDE 后端）
TASKBRIDGE_URL=http://127.0.0.1:8765
TASKBRIDGE_ENABLED=false

# 认证
API_KEYS=key1,key2,key3

# 默认代理模式: proxy（透明代理）/ bridge（任务桥）/ auto（自动选择）
DEFAULT_MODE=proxy
```

---

## 六、使用场景

### 场景 1：Claude Code CLI 通过中转使用

```bash
set ANTHROPIC_BASE_URL=http://127.0.0.1:9000
set ANTHROPIC_API_KEY=my-proxy-key
claude
```

### 场景 2：OpenAI SDK 客户端接入

```python
from openai import OpenAI
client = OpenAI(base_url="http://127.0.0.1:9000/v1", api_key="my-proxy-key")
resp = client.chat.completions.create(model="claude-sonnet-4-20250514", messages=[...])
```

### 场景 3：任务桥模式（请求转给 Copilot 处理）

```python
# 配置 DEFAULT_MODE=bridge
# 请求会转为 task 入队，由 VS Code Copilot 通过 MCP 处理
```

---

## 七、独立性设计

### 7.1 与 MCPIDE 的关系

| 维度 | 说明 |
|------|------|
| **代码独立** | 所有代码自包含在 `claudeAPI/` 目录中，不 import MCPIDE 的任何模块 |
| **架构参考** | 队列机制、日志方案、配置模式参考 MCPIDE 的设计思想，但重新实现 |
| **运行独立** | 独立端口 9000，独立数据库 `data/proxy.db`，独立日志 `logs/` |
| **可选联动** | 通过 HTTP 连接 MCPIDE 的任务桥（纯 HTTP 调用，无代码耦合） |

### 7.2 单独部署步骤

```bash
# 将 claudeAPI 文件夹复制到任意位置
cp -r claudeAPI /path/to/anywhere

cd /path/to/anywhere/claudeAPI

# 安装依赖
pip install -r requirements.txt

# 配置
cp .env.example .env
# 编辑 .env，填入 API Key 等

# 启动
python run.py
# 或
python run.py --port 9000 --host 0.0.0.0
```

### 7.3 独立自包含清单

本项目需要重写以下核心模块（参考 MCPIDE 但独立实现）：

| 模块 | MCPIDE 参考 | 重写说明 |
|------|-------------|---------|
| **任务队列** | `backend/app/core/queue_manager.py` | 简化版，仅保留核心队列功能 |
| **任务持久化** | `backend/app/core/task_store.py` | 独立 SQLite，表结构适配代理场景 |
| **事件推送** | `backend/app/core/event_hub.py` | WebSocket 广播，用于前端面板 |
| **MCP 适配器** | `backend/app/adapters/mcp_adapter.py` | 重写，工具名和参数适配代理场景 |
| **配置管理** | 无直接参考 | 全新，pydantic-settings + .env |
| **日志系统** | 参考 MCPIDE 的 RotatingFileHandler | 独立 logs/ 目录 |

---

## 八、核心代码设计（关键模块概要）

### 8.1 代理核心 — `app/proxy/base.py`

```python
from abc import ABC, abstractmethod
from typing import AsyncIterator

class BaseProxy(ABC):
    """代理基类，所有上游提供商继承此类"""
    
    @abstractmethod
    async def forward(self, request: dict, headers: dict) -> dict:
        """非流式转发"""
        ...
    
    @abstractmethod
    async def forward_stream(self, request: dict, headers: dict) -> AsyncIterator[bytes]:
        """流式转发（SSE）"""
        ...
    
    @abstractmethod
    def transform_request(self, request: dict) -> dict:
        """将统一请求格式转换为上游 API 的格式"""
        ...
    
    @abstractmethod
    def transform_response(self, response: dict) -> dict:
        """将上游 API 的响应转换为统一输出格式"""
        ...
```

### 8.2 Anthropic 代理 — `app/proxy/anthropic.py`

```python
class AnthropicProxy(BaseProxy):
    """转发到 Anthropic API (api.anthropic.com)"""
    
    async def forward(self, request, headers):
        # 1. 取出 x-api-key（优先用客户端的，回退到配置的）
        # 2. 构造 upstream 请求
        # 3. httpx.post → Anthropic API
        # 4. 返回原始响应（Anthropic 格式）
        ...
    
    async def forward_stream(self, request, headers):
        # SSE 流式转发
        # httpx.stream → yield chunks
        ...
```

### 8.3 路由策略 — `app/routes/anthropic.py`

```python
@router.post("/v1/messages")
async def create_message(request: Request):
    body = await request.json()
    headers = dict(request.headers)
    
    # 根据配置选择代理策略
    proxy = get_proxy_for_model(body.get("model", ""))
    
    if body.get("stream"):
        return StreamingResponse(
            proxy.forward_stream(body, headers),
            media_type="text/event-stream"
        )
    
    result = await proxy.forward(body, headers)
    return JSONResponse(result)
```

### 8.4 配置类 — `app/config.py`

```python
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # 服务器
    host: str = "127.0.0.1"
    port: int = 9000
    
    # 上游 Anthropic
    anthropic_api_key: str = ""
    anthropic_base_url: str = "https://api.anthropic.com"
    
    # 上游 OpenAI
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com"
    
    # 认证
    api_keys: str = ""  # 逗号分隔的允许 key 列表，空=不验证
    
    # 代理模式
    default_mode: str = "proxy"  # proxy / bridge
    
    # 任务桥（可选外部连接）
    taskbridge_url: str = "http://127.0.0.1:8765"
    taskbridge_enabled: bool = False
    
    # 日志
    log_dir: str = "logs"
    log_max_bytes: int = 5 * 1024 * 1024
    log_backup_count: int = 3
    
    class Config:
        env_file = ".env"
        env_prefix = "PROXY_"
```

---

## 九、数据库设计

### 9.1 表结构

```sql
-- API Key 管理
CREATE TABLE IF NOT EXISTS api_keys (
    key_id    TEXT PRIMARY KEY,
    key_hash  TEXT NOT NULL,          -- bcrypt hash
    name      TEXT NOT NULL DEFAULT '',
    enabled   INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_used  TEXT
);

-- 用量统计
CREATE TABLE IF NOT EXISTS usage_logs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id        TEXT,
    model         TEXT NOT NULL,
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms    INTEGER NOT NULL DEFAULT 0,
    status_code   INTEGER NOT NULL DEFAULT 200,
    created_at    TEXT NOT NULL
);

-- 请求日志（可选，可关闭）
CREATE TABLE IF NOT EXISTS request_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id      TEXT,
    method      TEXT NOT NULL,
    path        TEXT NOT NULL,
    model       TEXT,
    request_body  TEXT,    -- JSON（可配置是否记录）
    response_body TEXT,    -- JSON（可配置是否记录）
    status_code INTEGER NOT NULL,
    latency_ms  INTEGER NOT NULL,
    created_at  TEXT NOT NULL
);
```

---

## 十、关键注意事项

### 10.1 流式响应处理

Claude Code CLI 的请求几乎 100% 是流式的（`stream: true`），这是最关键的功能：
- 必须正确转发 SSE（Server-Sent Events）格式
- 保持 `event:` 和 `data:` 字段完整
- 不能缓冲整个响应再返回（会导致超时）

### 10.2 请求头透传

Claude Code CLI 会发送以下关键请求头：
- `x-api-key` — API 密钥
- `anthropic-version` — API 版本号（如 `2023-06-01`）
- `anthropic-beta` — Beta 功能标记
- 这些头必须原样转发到上游

### 10.3 错误处理

必须返回 Anthropic 格式的错误响应，否则 Claude Code CLI 会崩溃：
```json
{
  "type": "error",
  "error": {
    "type": "authentication_error",
    "message": "Invalid API key"
  }
}
```

### 10.4 并发处理

Claude Code 可能同时发多个请求（并发工具调用），代理必须支持并发转发。
