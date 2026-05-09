# Claude API 中转代理

> 独立的 Anthropic/OpenAI API 兼容中转代理服务，支持 Claude Code CLI 接入、Bridge 模式（MCP Agent 处理请求）和 Web 聊天界面。

## 快速开始

```bash
# 1. 安装依赖
pip install -r requirements.txt

# 2. 配置
cp .env.example .env
# 编辑 .env，至少配置 PROXY_ANTHROPIC_API_KEY

# 3. 启动
python run.py
```

服务启动后访问 `http://127.0.0.1:9000/health` 验证。

---

## Linux 云服务器部署

### 方式 1：一键部署脚本（推荐）

```bash
# 上传项目到服务器
scp -r claudeAPI/ user@server:/opt/claudeapi

# SSH 到服务器
ssh user@server

# 部署
cd /opt/claudeapi
chmod +x deploy.sh
./deploy.sh          # 自动创建 venv、安装依赖、启动服务

# 其他命令
./deploy.sh stop     # 停止
./deploy.sh restart  # 重启
./deploy.sh status   # 查看状态
./deploy.sh logs     # 查看日志
```

### 方式 2：Docker 部署

```bash
cd /opt/claudeapi

# 编辑配置
cp .env.example .env
vim .env

# 启动
docker compose up -d

# 查看日志
docker compose logs -f

# 停止
docker compose down
```

### 方式 3：systemd 服务

```bash
# 1. 部署代码
sudo mkdir -p /opt/claudeapi
sudo cp -r . /opt/claudeapi/
cd /opt/claudeapi

# 2. 创建虚拟环境
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 3. 配置
cp .env.example .env
vim .env  # 编辑配置

# 4. 安装 systemd 服务
sudo cp claudeapi.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable claudeapi
sudo systemctl start claudeapi

# 5. 查看状态
sudo systemctl status claudeapi
sudo journalctl -u claudeapi -f
```

### 方式 4：Nginx 反向代理（可选）

```bash
# 安装 Nginx
sudo apt install nginx

# 配置
sudo cp nginx.conf /etc/nginx/sites-available/claudeapi
sudo ln -s /etc/nginx/sites-available/claudeapi /etc/nginx/sites-enabled/
# 编辑 server_name 为你的域名
sudo vim /etc/nginx/sites-available/claudeapi

# 测试并重载
sudo nginx -t
sudo systemctl reload nginx

# SSL (Let's Encrypt)
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d api.example.com
```

---

## 两种运行模式

### Proxy 模式（默认）
直接转发请求到上游 API（Anthropic/OpenAI），适合做 API 网关或中转。

```bash
PROXY_DEFAULT_MODE=proxy python run.py
```

### Bridge 模式
请求进入任务队列，由 MCP Agent（如 VS Code Copilot）处理并返回结果。

```bash
PROXY_DEFAULT_MODE=bridge python run.py
```

Bridge 模式需要一个 Agent 连接来处理请求：
- **MCP 连接**：配置 `.vscode/mcp.json` 指向 `/mcp/sse`
- **HTTP 连接**：使用 `agent_simple.py` 或自定义 Agent 调用 HTTP 端点

---

## 接入 Claude Code CLI

```bash
# Windows
set ANTHROPIC_BASE_URL=http://127.0.0.1:9000
set ANTHROPIC_API_KEY=your-proxy-key
claude

# Linux/Mac
export ANTHROPIC_BASE_URL=http://127.0.0.1:9000
export ANTHROPIC_API_KEY=your-proxy-key
claude
```

## 接入 OpenAI SDK

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:9000/v1",
    api_key="your-proxy-key",
)

response = client.chat.completions.create(
    model="claude-sonnet-4-20250514",
    messages=[{"role": "user", "content": "Hello"}],
)
print(response.choices[0].message.content)
```

## API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/v1/messages` | Anthropic Messages API 兼容 |
| POST | `/v1/chat/completions` | OpenAI Chat Completions 兼容 |
| GET | `/v1/models` | 模型列表 |
| GET | `/v1/models/{id}` | 模型详情 |
| GET | `/health` | 健康检查 |
| GET | `/admin/stats` | 用量统计 |
| GET | `/admin/keys` | API Key 列表 |
| GET | `/docs` | Swagger UI 文档 |
| GET | `/chat` | Web 聊天界面 |
| GET | `/bridge/status` | Bridge 队列状态 |
| POST | `/bridge/agent/heartbeat` | Agent 心跳（HTTP） |
| GET | `/bridge/agent/wait` | Agent 等待任务（HTTP 长轮询） |
| POST | `/bridge/agent/submit` | Agent 提交结果（HTTP） |

## 配置说明

所有配置通过环境变量或 `.env` 文件设置，前缀 `PROXY_`：

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PROXY_HOST` | `127.0.0.1` | 监听地址 |
| `PROXY_PORT` | `9000` | 监听端口 |
| `PROXY_ANTHROPIC_API_KEY` | - | Anthropic API Key |
| `PROXY_ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | Anthropic API 地址 |
| `PROXY_OPENAI_API_KEY` | - | OpenAI API Key（可选） |
| `PROXY_OPENAI_BASE_URL` | `https://api.openai.com` | OpenAI API 地址 |
| `PROXY_API_KEYS` | 空 | 允许的代理 Key，逗号分隔，空=不验证 |
| `PROXY_DEFAULT_MODE` | `proxy` | 默认模式：proxy/bridge |

## 项目结构

```
claudeAPI/
├── run.py                 # 启动入口
├── requirements.txt       # Python 依赖
├── .env.example           # 配置模板
├── Dockerfile             # Docker 构建文件
├── docker-compose.yml     # Docker Compose 编排
├── deploy.sh              # Linux 一键部署脚本
├── claudeapi.service      # systemd 服务文件
├── nginx.conf             # Nginx 反向代理配置
├── agent_simple.py        # HTTP Echo Agent（测试用）
├── agent_mcp_stdio.py     # MCP stdio Agent 包装器
├── ACTIVATION_PROMPT.md   # Copilot Agent 激活提示词
├── app/
│   ├── main.py            # FastAPI 应用
│   ├── config.py          # 配置管理
│   ├── routes/            # 路由层
│   │   ├── anthropic.py   # /v1/messages
│   │   ├── openai.py      # /v1/chat/completions
│   │   ├── models.py      # /v1/models
│   │   ├── admin.py       # /admin/*
│   │   └── bridge.py      # /bridge/* + HTTP Agent 端点
│   ├── proxy/             # 代理策略层
│   │   ├── router.py      # 模式路由（proxy/bridge）
│   │   ├── anthropic.py   # Anthropic 上游代理
│   │   ├── openai.py      # OpenAI 上游代理
│   │   └── taskbridge.py  # Bridge 任务队列代理
│   ├── bridge/            # Bridge 模块
│   │   ├── __init__.py    # TaskQueue（异步任务队列）
│   │   └── mcp_endpoint.py # MCP SSE 工具端点
│   ├── middleware/        # 中间件
│   └── store/             # 数据层 (SQLite)
├── web/
│   └── chat.html          # Web 聊天界面
├── data/                  # 运行时数据
└── logs/                  # 日志文件
```

## 技术栈

- Python ≥ 3.11
- FastAPI + Uvicorn
- httpx（异步 HTTP 转发）
- pydantic-settings（配置管理）
- SQLite（API Key + 用量存储）
- MCP SDK（Bridge 模式 MCP 工具）
- Docker（容器化部署）
