"""
Request logging middleware — logs all API requests.
"""

import logging
import time

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

logger = logging.getLogger("claudeapi.access")


class RequestLoggerMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        start = time.monotonic()
        response = await call_next(request)
        elapsed_ms = int((time.monotonic() - start) * 1000)

        # Skip noisy paths
        path = request.url.path
        if path in ("/health",):
            return response

        logger.info(
            "%s %s → %s (%dms)",
            request.method,
            path,
            response.status_code,
            elapsed_ms,
        )

        return response
