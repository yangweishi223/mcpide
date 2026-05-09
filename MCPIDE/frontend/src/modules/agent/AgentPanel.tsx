import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Loader2, ImagePlus, X, Trash2, RotateCcw, AlertTriangle, Database } from "lucide-react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { useStore } from "../../store/useStore";
import { api } from "../../services/api";
import styles from "./AgentPanel.module.css";

marked.setOptions({ breaks: true, gfm: true });

function renderMd(text: string): string {
  try {
    const raw = marked.parse(text) as string;
    return DOMPurify.sanitize(raw);
  } catch {
    return DOMPurify.sanitize(text);
  }
}

function formatElapsed(startIso: string): string {
  const sec = Math.floor((Date.now() - new Date(startIso).getTime()) / 1000);
  if (sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface PendingImage {
  file: File;
  preview: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function AgentPanel() {
  const { messages, addMessage, updateMessage, clearMessages } = useStore();
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [images, setImages] = useState<PendingImage[]>([]);
  const [, setTick] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    return () => images.forEach((img) => URL.revokeObjectURL(img.preview));
  }, []);

  const hasPending = messages.some((m) => m.role === "pending");
  useEffect(() => {
    if (!hasPending) return;
    const iv = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, [hasPending]);

  const addImage = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) return;
    const preview = URL.createObjectURL(file);
    setImages((prev) => [...prev, { file, preview }]);
  }, []);

  const removeImage = useCallback((idx: number) => {
    setImages((prev) => {
      URL.revokeObjectURL(prev[idx].preview);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          e.preventDefault();
          const file = items[i].getAsFile();
          if (file) addImage(file);
          return;
        }
      }
    },
    [addImage],
  );

  const handleImageSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) {
        Array.from(e.target.files).forEach(addImage);
      }
      e.target.value = "";
    },
    [addImage],
  );

  const pollResult = useCallback(
    (taskId: string, pendingId: string) => {
      const iv = setInterval(async () => {
        try {
          const d = await api.getResult(taskId);
          if (d.status === "stalled") {
            clearInterval(iv);
            updateMessage(pendingId, {
              role: "stalled",
              content: "任务似乎已卡住（超过 5 分钟无响应）",
            });
          } else if (d.status === "cancelled") {
            clearInterval(iv);
            updateMessage(pendingId, {
              role: "assistant",
              content: "任务已取消",
              time: new Date().toISOString(),
            });
          } else if (d.status !== "pending") {
            clearInterval(iv);
            updateMessage(pendingId, {
              role: "assistant",
              content: d.result ?? JSON.stringify(d),
              time: d.completed_at ?? new Date().toISOString(),
            });
          }
        } catch {
          clearInterval(iv);
        }
      }, 2000);
      return iv;
    },
    [updateMessage],
  );

  const handleCancel = useCallback(
    async (taskId: string, msgId: string) => {
      try {
        await api.cancelTask(taskId);
        updateMessage(msgId, {
          role: "assistant",
          content: "任务已取消",
          time: new Date().toISOString(),
        });
      } catch {}
    },
    [updateMessage],
  );

  const handleRetry = useCallback(
    async (taskId: string, msgId: string) => {
      try {
        const d = await api.retryTask(taskId);
        updateMessage(msgId, {
          role: "pending",
          content: "",
          taskId: d.task_id,
          time: new Date().toISOString(),
        });
        pollResult(d.task_id, msgId);
      } catch (e: unknown) {
        updateMessage(msgId, {
          role: "assistant",
          content: `重试失败: ${e instanceof Error ? e.message : "未知错误"}`,
        });
      }
    },
    [updateMessage, pollResult],
  );

  const handleClearHistory = useCallback(async () => {
    if (!window.confirm("确定清空所有对话记录和后端任务历史吗？")) return;
    try {
      await api.clearHistory();
    } catch {}
    clearMessages();
  }, [clearMessages]);

  const handleSend = useCallback(async () => {
    let text = input.trim();
    if (!text && !images.length) return;
    if (sending) return;
    setInput("");
    setSending(true);

    const imagePayloads: {filename: string; base64_data: string; mime_type: string}[] = [];
    if (images.length) {
      for (const img of images) {
        try {
          const base64 = await fileToBase64(img.file);
          imagePayloads.push({
            filename: img.file.name,
            base64_data: base64,
            mime_type: img.file.type || "image/png",
          });
        } catch {}
        URL.revokeObjectURL(img.preview);
      }
      setImages([]);
      if (imagePayloads.length) {
        text += `\n\n[附加了 ${imagePayloads.length} 张图片，请分析图片内容]`;
      }
    }

    const userMsgId = crypto.randomUUID();
    addMessage({
      id: userMsgId,
      role: "user",
      content: text,
      time: new Date().toISOString(),
    });

    try {
      const d = await api.postTask(text, imagePayloads.length ? imagePayloads : undefined, useStore.getState().workspacePath);
      const pendingId = crypto.randomUUID();
      addMessage({
        id: pendingId,
        role: "pending",
        content: "",
        taskId: d.task_id,
        time: new Date().toISOString(),
      });
      pollResult(d.task_id, pendingId);
    } catch (e: unknown) {
      addMessage({
        id: crypto.randomUUID(),
        role: "assistant",
        content: `发送失败: ${e instanceof Error ? e.message : "未知错误"}`,
        time: new Date().toISOString(),
      });
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }, [input, sending, images, addMessage, pollResult]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  const canSend = !sending && (!!input.trim() || images.length > 0);

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <button
          className={styles.clearBtn}
          onClick={handleClearHistory}
          title="清空对话和任务历史"
          disabled={messages.length === 0}
        >
          <Trash2 size={14} />
          <span>清空</span>
        </button>
        <button
          className={styles.clearBtn}
          onClick={async () => {
            try {
              const s = await api.taskStats();
              alert(`任务统计：\n排队: ${s.queued}\n处理中: ${s.assigned}\n已完成: ${s.completed}\n已卡住: ${s.stalled}\n已取消: ${s.cancelled}\n合计: ${s.total}`);
            } catch {}
          }}
          title="查看任务存储统计"
        >
          <Database size={14} />
          <span>统计</span>
        </button>
      </div>
      <div className={styles.messages}>
        {messages.length === 0 && (
          <div className={styles.empty}>发送任务让 Cursor Agent 处理</div>
        )}
        {messages.map((msg) => (
          <div key={msg.id} className={`${styles.msg} ${styles[msg.role]}`}>
            {msg.role === "pending" ? (
              <div className={styles.pendingRow}>
                <div className={styles.pendingInfo}>
                  <Loader2 size={14} className={styles.spin} />
                  <span>Cursor Agent 处理中… ({formatElapsed(msg.time)})</span>
                </div>
                {msg.taskId && (
                  <button
                    className={styles.cancelBtn}
                    onClick={() => handleCancel(msg.taskId!, msg.id)}
                    title="取消任务"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ) : msg.role === "stalled" ? (
              <div className={styles.stalledBox}>
                <div className={styles.stalledHeader}>
                  <AlertTriangle size={14} />
                  <span>{msg.content}</span>
                </div>
                {msg.taskId && (
                  <div className={styles.stalledActions}>
                    <button
                      className={styles.retryBtn}
                      onClick={() => handleRetry(msg.taskId!, msg.id)}
                    >
                      <RotateCcw size={12} />
                      <span>重试</span>
                    </button>
                    <button
                      className={styles.cancelBtnText}
                      onClick={() => handleCancel(msg.taskId!, msg.id)}
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            ) : msg.role === "user" ? (
              <div className={styles.bubble}>{msg.content}</div>
            ) : (
              <div
                className={styles.bubble}
                dangerouslySetInnerHTML={{ __html: renderMd(msg.content) }}
              />
            )}
            <div className={styles.time}>
              {new Date(msg.time).toLocaleTimeString("zh-CN", { hour12: false })}
              {msg.taskId ? ` #${msg.taskId}` : ""}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {images.length > 0 && (
        <div className={styles.imagePreview}>
          {images.map((img, i) => (
            <div key={img.preview} className={styles.thumb}>
              <img src={img.preview} alt="" />
              <button className={styles.thumbRemove} onClick={() => removeImage(i)} title="移除图片" aria-label="移除图片">
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.inputAreaWrap}>
        <div className={styles.inputBox}>
          <textarea
            ref={inputRef}
            className={styles.textarea}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = e.target.scrollHeight + "px";
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="输入任务… Ctrl+Enter 发送 | 可粘贴图片"
            rows={1}
          />
          <div className={styles.inputActions}>
            <button
              className={styles.attachBtn}
              onClick={() => imageInputRef.current?.click()}
              title="上传图片"
            >
              <ImagePlus size={15} />
            </button>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={handleImageSelect}
              title="选择图片文件"
              aria-label="选择图片文件"
            />
            <button className={styles.sendBtn} onClick={handleSend} disabled={!canSend}>
              {sending ? <Loader2 size={14} className={styles.spin} /> : <Send size={14} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
