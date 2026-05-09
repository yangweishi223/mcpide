from typing import Optional

from pydantic import BaseModel


class TaskImage(BaseModel):
    """图片附件：前端传 base64 + MIME 类型"""
    filename: str
    base64_data: str          # 纯 base64（不含 data:xxx;base64, 前缀）
    mime_type: str = "image/png"


class TaskRequest(BaseModel):
    content: str
    metadata: Optional[dict] = None
    images: Optional[list[TaskImage]] = None
    workspace_path: Optional[str] = None


class WorkspaceRequest(BaseModel):
    path: str


class FileSaveRequest(BaseModel):
    path: str
    content: str
