"""
BaseProxy — Abstract base class for all upstream proxy implementations.
"""

from abc import ABC, abstractmethod
from typing import AsyncIterator


class BaseProxy(ABC):
    """All proxy backends (Anthropic, OpenAI, Ollama, TaskBridge) inherit this."""

    @abstractmethod
    async def forward(self, body: dict, headers: dict) -> dict:
        """
        Non-streaming forward: send request to upstream, return full response dict.
        """
        ...

    @abstractmethod
    async def forward_stream(self, body: dict, headers: dict) -> AsyncIterator[bytes]:
        """
        Streaming forward: yield raw SSE byte chunks from upstream.
        """
        ...

    @abstractmethod
    def name(self) -> str:
        """Human-readable name of this proxy backend."""
        ...
