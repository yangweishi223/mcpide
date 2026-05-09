import { useEffect, useCallback } from "react";
import type { HostMessage, WebviewCommand, WebviewMessage } from "../types";

/**
 * Hook that wires the webview to the Cursor/VS Code host.
 * - Listens on window.addEventListener("message") for host → webview events
 * - Exposes `send` to post messages back via vscode.postMessage
 */
export function useHostMessaging(
  onMessage: (msg: HostMessage) => void
) {
  const send = useCallback((cmd: WebviewCommand) => {
    (window as Window & typeof globalThis & { vscode?: { postMessage: (msg: WebviewMessage) => void } }).vscode?.postMessage({
      type: "command",
      command: cmd.type,
    });
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent<HostMessage>) => {
      onMessage(event.data);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onMessage]);

  return { send };
}
