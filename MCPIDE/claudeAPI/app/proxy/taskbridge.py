"""
TaskBridgeProxy — Converts API requests into tasks for the Copilot agent.

Instead of forwarding to an upstream API, this proxy:
1. Formats the user's request as a task
2. Queues it via task_queue
3. Waits for the Copilot agent (connected via MCP) to process it
4. Returns the agent's response formatted as an API response
"""

import asyncio
import json
import logging
import uuid
from typing import AsyncIterator

from .base import BaseProxy
from ..bridge import task_queue

logger = logging.getLogger("claudeapi.proxy.taskbridge")

# Default timeout waiting for agent response (seconds)
DEFAULT_TIMEOUT = 300


class TaskBridgeProxy(BaseProxy):
    """
    Proxy that routes requests through the internal task queue to a Copilot agent.
    """

    def name(self) -> str:
        return "taskbridge"

    async def forward(self, body: dict, headers: dict) -> dict:
        """
        Convert request body to a task, queue it, wait for agent to process.
        Returns the result formatted as an Anthropic Messages API response.
        """
        # Check if agent is alive
        if not task_queue.is_agent_alive():
            return {
                "type": "error",
                "error": {
                    "type": "overloaded_error",
                    "message": "No Copilot agent is connected. Please start a Copilot session with MCP bridge.",
                },
            }

        # Extract messages from request body
        messages = body.get("messages", [])
        model = body.get("model", "unknown")
        max_tokens = body.get("max_tokens", 4096)

        # Build task content from messages
        content = self._format_messages(messages, model)

        # Generate task ID and submit
        task_id = f"api-{uuid.uuid4().hex[:12]}"
        try:
            future = await task_queue.submit_task(task_id, content, metadata={
                "source": "api",
                "model": model,
                "max_tokens": max_tokens,
                "format": self._detect_format(headers),
            })

            # Wait for agent to process the task
            result_text = await asyncio.wait_for(future, timeout=DEFAULT_TIMEOUT)

            # Format as API response based on the original request format
            request_format = self._detect_format(headers)
            if request_format == "openai":
                return self._format_openai_response(result_text, model)
            else:
                return self._format_anthropic_response(result_text, model)

        except asyncio.TimeoutError:
            # Cancel the waiter
            task_queue.waiters.pop(task_id, None)
            return {
                "type": "error",
                "error": {
                    "type": "timeout_error",
                    "message": f"Agent did not respond within {DEFAULT_TIMEOUT}s.",
                },
            }
        except Exception as e:
            logger.error("TaskBridge error: %s", e, exc_info=True)
            return {
                "type": "error",
                "error": {
                    "type": "api_error",
                    "message": str(e),
                },
            }

    async def forward_stream(self, body: dict, headers: dict) -> AsyncIterator[bytes]:
        """
        For task bridge mode, we don't support true streaming.
        We wait for the full response and emit it as a single SSE event.
        """
        result = await self.forward(body, headers)
        request_format = self._detect_format(headers)

        if request_format == "openai":
            # Emit as OpenAI SSE format
            chunk = {
                "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
                "object": "chat.completion.chunk",
                "model": body.get("model", "copilot"),
                "choices": [{
                    "index": 0,
                    "delta": {"content": result.get("choices", [{}])[0].get("message", {}).get("content", "")},
                    "finish_reason": "stop",
                }],
            }
            yield f"data: {json.dumps(chunk)}\n\n".encode()
            yield b"data: [DONE]\n\n"
        else:
            # Emit as Anthropic SSE format
            content_text = ""
            for block in result.get("content", []):
                if block.get("type") == "text":
                    content_text = block.get("text", "")

            yield f'event: message_start\ndata: {json.dumps({"type": "message_start", "message": result})}\n\n'.encode()
            yield f'event: content_block_start\ndata: {json.dumps({"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}})}\n\n'.encode()
            yield f'event: content_block_delta\ndata: {json.dumps({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": content_text}})}\n\n'.encode()
            yield f'event: content_block_stop\ndata: {json.dumps({"type": "content_block_stop", "index": 0})}\n\n'.encode()
            yield f'event: message_stop\ndata: {json.dumps({"type": "message_stop"})}\n\n'.encode()

    def _format_messages(self, messages: list, model: str) -> str:
        """Convert chat messages to a readable task content string."""
        parts = [f"[Model: {model}]"]
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if isinstance(content, list):
                # Handle multimodal content blocks
                text_parts = []
                for block in content:
                    if isinstance(block, str):
                        text_parts.append(block)
                    elif isinstance(block, dict) and block.get("type") == "text":
                        text_parts.append(block.get("text", ""))
                content = "\n".join(text_parts)
            parts.append(f"[{role}]: {content}")
        return "\n".join(parts)

    def _detect_format(self, headers: dict) -> str:
        """Detect if the request is OpenAI or Anthropic format based on headers/path."""
        # If x-api-key is present, it's likely Anthropic format
        if "x-api-key" in headers:
            return "anthropic"
        # If Authorization: Bearer is present, likely OpenAI
        if "authorization" in headers:
            return "openai"
        return "anthropic"  # default

    def _format_anthropic_response(self, result_text: str, model: str) -> dict:
        """Format agent result as Anthropic Messages API response."""
        return {
            "id": f"msg_{uuid.uuid4().hex[:12]}",
            "type": "message",
            "role": "assistant",
            "model": model,
            "content": [
                {"type": "text", "text": result_text}
            ],
            "stop_reason": "end_turn",
            "stop_sequence": None,
            "usage": {
                "input_tokens": 0,
                "output_tokens": 0,
            },
        }

    def _format_openai_response(self, result_text: str, model: str) -> dict:
        """Format agent result as OpenAI Chat Completions response."""
        return {
            "id": f"chatcmpl-{uuid.uuid4().hex[:12]}",
            "object": "chat.completion",
            "model": model,
            "choices": [{
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": result_text,
                },
                "finish_reason": "stop",
            }],
            "usage": {
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
            },
        }
