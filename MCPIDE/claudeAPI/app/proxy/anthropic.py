"""
AnthropicProxy — Forward requests to the Anthropic Messages API.

Handles both streaming (SSE) and non-streaming responses.
"""

import logging
from typing import AsyncIterator

import httpx

from ..config import settings
from .base import BaseProxy

logger = logging.getLogger("claudeapi.proxy.anthropic")

# Timeout: 5 min for long-running generations
_TIMEOUT = httpx.Timeout(connect=10, read=300, write=30, pool=10)


class AnthropicProxy(BaseProxy):

    def name(self) -> str:
        return "anthropic"

    def _build_headers(self, client_headers: dict) -> dict:
        """
        Build upstream headers.
        - Use client's x-api-key if present, else fall back to config.
        - Pass through anthropic-version, anthropic-beta, content-type.
        """
        upstream_key = client_headers.get("x-api-key", "") or settings.anthropic_api_key
        h = {
            "x-api-key": upstream_key,
            "content-type": "application/json",
        }
        # Pass through Anthropic-specific headers
        for name in ("anthropic-version", "anthropic-beta"):
            val = client_headers.get(name)
            if val:
                h[name] = val
        # Default version if client didn't send one
        if "anthropic-version" not in h:
            h["anthropic-version"] = "2023-06-01"
        return h

    async def forward(self, body: dict, headers: dict) -> dict:
        """Non-streaming: POST to /v1/messages, return JSON response."""
        body_copy = {**body, "stream": False}
        upstream_headers = self._build_headers(headers)
        url = f"{settings.anthropic_base_url}/v1/messages"

        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.post(url, json=body_copy, headers=upstream_headers)

        if resp.status_code != 200:
            logger.warning("Anthropic upstream error %s: %s", resp.status_code, resp.text[:200])
            return resp.json()

        return resp.json()

    async def forward_stream(self, body: dict, headers: dict) -> AsyncIterator[bytes]:
        """Streaming: POST to /v1/messages with stream=true, yield raw SSE chunks."""
        body_copy = {**body, "stream": True}
        upstream_headers = self._build_headers(headers)
        url = f"{settings.anthropic_base_url}/v1/messages"

        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            async with client.stream(
                "POST", url, json=body_copy, headers=upstream_headers,
            ) as resp:
                if resp.status_code != 200:
                    error_body = await resp.aread()
                    logger.warning("Anthropic stream error %s: %s", resp.status_code, error_body[:200])
                    yield error_body
                    return

                async for chunk in resp.aiter_bytes():
                    yield chunk
