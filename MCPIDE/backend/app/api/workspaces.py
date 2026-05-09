import logging
import os
import pathlib

from fastapi import APIRouter, HTTPException, Query

from ..core.constants import IGNORE_DIRS, IGNORE_EXTS, BINARY_EXTS
from ..core.queue_manager import qm
from ..models.schemas import WorkspaceRequest, FileSaveRequest

logger = logging.getLogger("mcpide.workspaces")

MINIMAL_IGNORE_DIRS = {".git", ".svn"}
MINIMAL_IGNORE_EXTS: set[str] = set()

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))

router = APIRouter(tags=["workspaces"])


async def open_workspace(req: WorkspaceRequest):
    p = os.path.abspath(req.path)
    if not os.path.isdir(p):
        raise HTTPException(400, f"路径不存在或不是文件夹: {p}")
    qm.workspace_path = p
    logger.info("Workspace set: %s", p)
    return {"status": "ok", "workspace_path": p}


async def get_workspace():
    return {"workspace_path": qm.workspace_path}


def _build_tree(
    root: str,
    rel: str = "",
    depth: int = 0,
    max_depth: int = 6,
    ignore_dirs: set | None = None,
    ignore_exts: set | None = None,
) -> list:
    if depth > max_depth:
        return []
    full = os.path.join(root, rel) if rel else root
    if not os.path.isdir(full):
        return []

    if ignore_dirs is None:
        ignore_dirs = IGNORE_DIRS
    if ignore_exts is None:
        ignore_exts = IGNORE_EXTS

    items = []
    try:
        entries = sorted(
            os.listdir(full),
            key=lambda x: (not os.path.isdir(os.path.join(full, x)), x.lower()),
        )
    except PermissionError:
        return []

    for name in entries:
        if name in ignore_dirs:
            continue
        child_full = os.path.join(full, name)
        child_rel = os.path.join(rel, name) if rel else name
        ext = pathlib.Path(name).suffix.lower()
        if ext in ignore_exts:
            continue

        if os.path.isdir(child_full):
            children = _build_tree(
                root, child_rel, depth + 1, max_depth, ignore_dirs, ignore_exts
            )
            items.append({
                "name": name,
                "path": child_rel.replace("\\", "/"),
                "type": "dir",
                "children": children,
            })
        else:
            size = 0
            try:
                size = os.path.getsize(child_full)
            except OSError:
                pass
            is_bin = pathlib.Path(name).suffix.lower() in BINARY_EXTS
            items.append({
                "name": name,
                "path": child_rel.replace("\\", "/"),
                "type": "file",
                "size": size,
                "binary": is_bin,
            })
    return items


async def get_workspace_tree():
    if not qm.workspace_path:
        raise HTTPException(400, "工作区未设置，请先 POST /workspace")
    tree = _build_tree(
        qm.workspace_path,
        ignore_dirs=MINIMAL_IGNORE_DIRS,
        ignore_exts=MINIMAL_IGNORE_EXTS,
        max_depth=8,
    )
    return {"workspace_path": qm.workspace_path, "tree": tree}


def _is_binary_file(filepath: str) -> bool:
    ext = pathlib.Path(filepath).suffix.lower()
    if ext in BINARY_EXTS:
        return True
    try:
        with open(filepath, "rb") as f:
            chunk = f.read(8192)
        if b"\x00" in chunk:
            return True
    except Exception:
        pass
    return False


def _human_size(size: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024:
            return f"{size:.1f} {unit}" if unit != "B" else f"{size} {unit}"
        size /= 1024
    return f"{size:.1f} TB"


async def read_workspace_file(
    path: str = Query(..., description="相对于工作区的文件路径"),
):
    if not qm.workspace_path:
        raise HTTPException(400, "工作区未设置")
    full = os.path.realpath(os.path.join(qm.workspace_path, path))
    if not full.startswith(os.path.realpath(qm.workspace_path)):
        raise HTTPException(403, "路径越界")
    if not os.path.isfile(full):
        raise HTTPException(404, f"文件不存在: {path}")

    file_size = os.path.getsize(full)

    if _is_binary_file(full):
        name = os.path.basename(full)
        ext = pathlib.Path(full).suffix.lower()
        return {
            "path": path,
            "content": f"[二进制文件] {name}\n类型: {ext or '未知'}\n大小: {_human_size(file_size)}",
            "size": file_size,
            "binary": True,
        }

    try:
        with open(full, encoding="utf-8", errors="replace") as f:
            content = f.read()
        return {"path": path, "content": content, "size": len(content), "binary": False}
    except Exception as e:
        logger.error("Failed to read file %s", full, exc_info=True)
        raise HTTPException(500, str(e))


async def save_workspace_file(req: FileSaveRequest):
    if not qm.workspace_path:
        raise HTTPException(400, "工作区未设置")
    full = os.path.realpath(os.path.join(qm.workspace_path, req.path))
    if not full.startswith(os.path.realpath(qm.workspace_path)):
        raise HTTPException(403, "路径越界")
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f:
        f.write(req.content)
    return {"status": "ok", "path": req.path}


# API routes (prefixed versions — canonical paths are in compat.py)
router.add_api_route("/api/workspaces/open", open_workspace, methods=["POST"])
router.add_api_route("/api/workspaces/current", get_workspace, methods=["GET"])
router.add_api_route("/api/workspaces/tree", get_workspace_tree, methods=["GET"])
router.add_api_route("/api/workspaces/file", read_workspace_file, methods=["GET"])
router.add_api_route("/api/workspaces/file/save", save_workspace_file, methods=["POST"])
