"""Backward-compatible API routes.

Maps old paths to the same handler functions so existing integrations
(test_client.py, external agents) keep working.
"""

from fastapi import APIRouter

from .tasks import (
    create_task, get_task_result, list_tasks,
    cancel_task, retry_task, cleanup_tasks_api, clear_history_api, task_stats_api,
)
from .workspaces import (
    open_workspace,
    get_workspace,
    get_workspace_tree,
    read_workspace_file,
    save_workspace_file,
)
from .runtime import health

router = APIRouter(tags=["compat"], include_in_schema=False)

# Task paths (fixed routes must come before parameterized ones)
router.add_api_route("/tasks/cleanup", cleanup_tasks_api, methods=["POST"])
router.add_api_route("/tasks/clear-history", clear_history_api, methods=["POST"])
router.add_api_route("/tasks/stats", task_stats_api, methods=["GET"])
router.add_api_route("/task", create_task, methods=["POST"])
router.add_api_route("/result/{task_id}", get_task_result, methods=["GET"])
router.add_api_route("/tasks", list_tasks, methods=["GET"])
router.add_api_route("/tasks/{task_id}/cancel", cancel_task, methods=["POST"])
router.add_api_route("/tasks/{task_id}/retry", retry_task, methods=["POST"])

# Workspace paths
router.add_api_route("/workspace", open_workspace, methods=["POST"])
router.add_api_route("/workspace", get_workspace, methods=["GET"])
router.add_api_route("/workspace/tree", get_workspace_tree, methods=["GET"])
router.add_api_route("/workspace/file", read_workspace_file, methods=["GET"])
router.add_api_route("/workspace/save", save_workspace_file, methods=["POST"])

# Health
router.add_api_route("/health", health, methods=["GET"])
