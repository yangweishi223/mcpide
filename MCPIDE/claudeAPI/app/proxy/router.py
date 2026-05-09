"""
ProxyRouter — Routes requests to the appropriate proxy backend based on model name and config.

Supports two modes:
  - "proxy": Forward directly to upstream API (Anthropic/OpenAI)
  - "bridge": Route through internal task queue → Copilot agent processes via MCP
"""

import logging

from ..config import settings
from .base import BaseProxy
from .anthropic import AnthropicProxy
from .openai import OpenAIProxy
from .taskbridge import TaskBridgeProxy

logger = logging.getLogger("claudeapi.proxy.router")

# Singleton proxy instances
_anthropic_proxy = AnthropicProxy()
_openai_proxy = OpenAIProxy()
_taskbridge_proxy = TaskBridgeProxy()

# Model name prefixes → proxy mapping
_MODEL_PREFIXES = {
    "claude": _anthropic_proxy,
    "gpt": _openai_proxy,
    "o1": _openai_proxy,
    "o3": _openai_proxy,
    "o4": _openai_proxy,
}


def get_proxy_for_model(model: str) -> BaseProxy:
    """
    Determine which proxy to use based on mode and model name.

    Bridge mode: ALL requests go through TaskBridgeProxy to Copilot agent.
    Proxy mode: Route by model name prefix.
    """
    # Bridge mode: all requests go through task bridge
    if settings.default_mode == "bridge":
        logger.debug("Bridge mode: routing model '%s' to TaskBridge", model)
        return _taskbridge_proxy

    # Proxy mode: route by model name
    model_lower = model.lower()
    for prefix, proxy in _MODEL_PREFIXES.items():
        if model_lower.startswith(prefix):
            logger.debug("Model '%s' routed to %s proxy", model, proxy.name())
            return proxy

    # Default: Anthropic
    logger.debug("Model '%s' has no prefix match, defaulting to Anthropic proxy", model)
    return _anthropic_proxy


def get_anthropic_proxy() -> AnthropicProxy:
    """Direct access to the Anthropic proxy."""
    return _anthropic_proxy


def get_openai_proxy() -> OpenAIProxy:
    """Direct access to the OpenAI proxy."""
    return _openai_proxy


def get_taskbridge_proxy() -> TaskBridgeProxy:
    """Direct access to the TaskBridge proxy."""
    return _taskbridge_proxy
