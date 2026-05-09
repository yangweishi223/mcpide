# =============================================
# claudeAPI — Multi-stage Docker Build
# =============================================
FROM python:3.11-slim AS base

# Prevent Python from writing .pyc files and enable unbuffered output
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first for better layer caching
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ ./app/
COPY web/ ./web/
COPY run.py .
COPY agent_mcp_stdio.py .
COPY agent_simple.py .

# Create directories for runtime data
RUN mkdir -p data logs

# Default environment
ENV PROXY_HOST=0.0.0.0 \
    PROXY_PORT=9000 \
    PROXY_DEFAULT_MODE=proxy \
    PROXY_LOG_DIR=logs

EXPOSE 9000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:9000/health || exit 1

# Run the server
CMD ["python", "run.py"]
