export interface WsEvent {
  event: string;
  topic: string;
  ts: string;
  payload: Record<string, unknown>;
}

type WsHandler = (evt: WsEvent) => void;

class WsClient {
  private socket: WebSocket | null = null;
  private handlers: WsHandler[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private maxDelay = 30000;
  private url = "ws://127.0.0.1:8765/ws";

  connect() {
    if (this.socket?.readyState === WebSocket.OPEN) return;

    try {
      this.socket = new WebSocket(this.url);

      this.socket.onopen = () => {
        this.reconnectDelay = 1000;
        this.startPing();
      };

      this.socket.onmessage = (e) => {
        if (e.data === "pong") return;
        try {
          const evt: WsEvent = JSON.parse(e.data);
          this.handlers.forEach((h) => h(evt));
        } catch {
          /* ignore non-json */
        }
      };

      this.socket.onclose = () => this.scheduleReconnect();
      this.socket.onerror = () => this.socket?.close();
    } catch {
      this.scheduleReconnect();
    }
  }

  private pingInterval: ReturnType<typeof setInterval> | null = null;

  private startPing() {
    this.stopPing();
    this.pingInterval = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.send("ping");
      }
    }, 30000);
  }

  private stopPing() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private scheduleReconnect() {
    this.stopPing();
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxDelay);
      this.connect();
    }, this.reconnectDelay);
  }

  on(handler: WsHandler) {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  disconnect() {
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }
}

export const wsClient = new WsClient();
