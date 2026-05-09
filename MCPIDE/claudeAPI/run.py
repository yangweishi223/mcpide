#!/usr/bin/env python
"""
Claude API Proxy — Startup entry point.

Usage:
    python run.py
    python run.py --port 9000 --host 0.0.0.0
"""

import click
import uvicorn


@click.command()
@click.option("--host", default=None, help="监听地址 (默认读取 .env 中的 PROXY_HOST)")
@click.option("--port", default=None, type=int, help="监听端口 (默认读取 .env 中的 PROXY_PORT)")
@click.option("--reload", is_flag=True, help="开发模式: 文件变更自动重载")
def main(host: str | None, port: int | None, reload: bool):
    """启动 Claude API 中转代理服务器"""
    from app.config import settings

    _host = host or settings.host
    _port = port or settings.port

    uvicorn.run(
        "app.main:app",
        host=_host,
        port=_port,
        reload=reload,
    )


if __name__ == "__main__":
    main()
