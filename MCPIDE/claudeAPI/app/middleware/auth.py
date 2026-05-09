"""
Auth middleware — API Key authentication.

Checks x-api-key or Authorization: Bearer headers.
Skips auth for health check and models endpoints when configured.
"""

import logging

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from ..config import settings

logger = logging.getLogger("claudeapi.middleware.auth")

# Paths that skip authentication
_PUBLIC_PATHS = {"/health", "/docs", "/openapi.json", "/redoc"}


class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Skip if auth not enabled
        if not settings.auth_enabled:
            return await call_next(request)

        path = request.url.path

        # Skip public endpoints
        if path in _PUBLIC_PATHS:
            return await call_next(request)

        # Extract API key from headers
        api_key = self._extract_key(request)

        if not api_key:
            return self._error_response(
                401,
                "authentication_error",
                "Missing API key. Provide via x-api-key header or Authorization: Bearer header.",
            )

        if api_key not in settings.api_key_list:
            logger.warning("Invalid API key attempt: %s...", api_key[:8])
            return self._error_response(
                401,
                "authentication_error",
                "Invalid API key.",
            )

        return await call_next(request)

    @staticmethod
    def _extract_key(request: Request) -> str:
        """Extract API key from x-api-key or Authorization header."""
        # Anthropic style
        key = request.headers.get("x-api-key", "")
        if key:
            return key

        # OpenAI style
        auth = request.headers.get("authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:]

        return ""

    @staticmethod
    def _error_response(status: int, error_type: str, message: str) -> JSONResponse:
        """Return Anthropic-formatted error response."""
        return JSONResponse(
            status_code=status,
            content={
                "type": "error",
                "error": {
                    "type": error_type,
                    "message": message,
                },
            },
        )
