export const WebSocketEvent = {
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  ERROR: 'error',
  MESSAGE: 'message',
  STATUS_CHANGE: 'status_change'
} as const;

export type WebSocketEvent = typeof WebSocketEvent[keyof typeof WebSocketEvent];

export interface WebSocketMessage {
  type: string;
  sessionId?: string;
  message?: string;
  timestamp?: string;
  [key: string]: any;
}

export interface WebSocketConfig {
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
  heartbeatInterval?: number;
}

type EventListener = (...args: any[]) => void;

export class WebSocketService {
  private ws: WebSocket | null = null;
  private url: string = '';
  private listeners: Map<string, EventListener[]> = new Map();
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;
  private reconnectInterval: number = 5000;
  private heartbeatInterval: number = 30000;
  private heartbeatTimer: number | null = null;
  private isIntentionalDisconnect: boolean = false;

  constructor(config: WebSocketConfig = {}) {
    this.maxReconnectAttempts = config.maxReconnectAttempts || 5;
    this.reconnectInterval = config.reconnectInterval || 5000;
    this.heartbeatInterval = config.heartbeatInterval || 30000;
  }

  connect(url: string): void {
    this.url = url;
    this.isIntentionalDisconnect = false;
    this.createConnection();
  }

  private createConnection(): void {
    try {
      this.ws = new WebSocket(this.url);
      this.setupEventListeners();
    } catch (error) {
      this.emit(WebSocketEvent.ERROR, `連線失敗: ${error}`);
    }
  }

  private setupEventListeners(): void {
    if (!this.ws) return;

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.emit(WebSocketEvent.CONNECT);
      this.emit(WebSocketEvent.STATUS_CHANGE, 'connected');
      this.startHeartbeat();
    };

    this.ws.onclose = (event) => {
      this.stopHeartbeat();
      this.emit(WebSocketEvent.DISCONNECT, event);
      this.emit(WebSocketEvent.STATUS_CHANGE, 'disconnected');
      
      if (!this.isIntentionalDisconnect) {
        this.handleReconnect();
      }
    };

    this.ws.onerror = (error) => {
      this.emit(WebSocketEvent.ERROR, `WebSocket 錯誤: ${error}`);
      this.emit(WebSocketEvent.STATUS_CHANGE, 'error');
    };

    this.ws.onmessage = (event) => {
      try {
        let data = event.data;
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch {
            // 如果無法解析 JSON，保持原始字符串
          }
        }
        this.emit(WebSocketEvent.MESSAGE, data);
      } catch (error) {
        console.error('處理 WebSocket 訊息時發生錯誤:', error);
      }
    };
  }

  private handleReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      this.emit(WebSocketEvent.STATUS_CHANGE, 'reconnecting');
      
      setTimeout(() => {
        if (!this.isIntentionalDisconnect) {
          this.createConnection();
        }
      }, this.reconnectInterval);
    } else {
      this.emit(WebSocketEvent.ERROR, '達到最大重連次數，連線失敗');
      this.emit(WebSocketEvent.STATUS_CHANGE, 'failed');
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.isActive()) {
        this.sendMessage(JSON.stringify({
          type: 'ping',
          timestamp: new Date().toISOString()
        }));
      }
    }, this.heartbeatInterval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  sendMessage(message: string | WebSocketMessage): boolean {
    if (!this.isActive()) {
      console.warn('WebSocket 未連線，無法發送訊息');
      return false;
    }

    try {
      const messageStr = typeof message === 'string' ? message : JSON.stringify(message);
      this.ws!.send(messageStr);
      return true;
    } catch (error) {
      console.error('發送訊息失敗:', error);
      this.emit(WebSocketEvent.ERROR, `發送訊息失敗: ${error}`);
      return false;
    }
  }

  sendBinary(data: Blob | ArrayBuffer | Int16Array): boolean {
    if (!this.isActive()) {
      console.warn('WebSocket 未連線，無法發送二進制數據');
      return false;
    }

    try {
      // 如果是 Int16Array，轉換為 ArrayBuffer
      if (data instanceof Int16Array) {
        this.ws!.send(data.buffer);
      } else {
        this.ws!.send(data);
      }
      return true;
    } catch (error) {
      console.error('發送二進制數據失敗:', error);
      this.emit(WebSocketEvent.ERROR, `發送二進制數據失敗: ${error}`);
      return false;
    }
  }

  disconnect(): void {
    this.isIntentionalDisconnect = true;
    this.stopHeartbeat();
    
    if (this.ws) {
      // 發送斷線通知
      this.sendMessage({
        type: 'disconnect',
        reason: 'user_disconnect',
        timestamp: new Date().toISOString()
      });
      
      this.ws.close();
      this.ws = null;
    }
  }

  isActive(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  isConnecting(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.CONNECTING;
  }

  getReadyState(): number | null {
    return this.ws ? this.ws.readyState : null;
  }

  getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  // 事件管理
  on(event: WebSocketEvent, listener: EventListener): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
  }

  off(event: WebSocketEvent, listener: EventListener): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      const index = listeners.indexOf(listener);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  removeAllListeners(event?: WebSocketEvent): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  private emit(event: WebSocketEvent, ...args: any[]): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          listener(...args);
        } catch (error) {
          console.error(`事件監聽器執行錯誤 (${event}):`, error);
        }
      });
    }
  }

  // 工具方法
  buildAuthenticatedUrl(baseUrl: string, accessToken: string, scheduleMeetingId?: string): string {
    const url = new URL(`${baseUrl}/ws/audio-recording`);
    url.searchParams.append('access_token', accessToken);
    
    if (scheduleMeetingId) {
      url.searchParams.append('scheduleMeetingId', scheduleMeetingId);
    }
    
    return url.toString();
  }

  // 身份認證
  authenticate(accessToken: string, scheduleMeetingId?: string): boolean {
    const authMessage: WebSocketMessage = {
      type: 'authenticate',
      authorization: `Bearer ${accessToken}`,
      token: accessToken,
      timestamp: new Date().toISOString(),
      ...(scheduleMeetingId && { scheduleMeetingId })
    };

    return this.sendMessage(authMessage);
  }

  // 錄音控制
  startRecording(sessionId: string, config?: any): boolean {
    const message: WebSocketMessage = {
      type: 'start_recording',
      sessionId,
      config: {
        sampleRate: 16000,
        channels: 1,
        bitDepth: 16,
        ...config
      }
    };

    return this.sendMessage(message);
  }

  stopRecording(sessionId: string): boolean {
    const message: WebSocketMessage = {
      type: 'stop_recording',
      sessionId
    };

    return this.sendMessage(message);
  }
}
