import { useState, useEffect, useRef, useCallback } from 'react';
import { formatFileSize, formatDuration, generateId, formatTimestamp } from './utils';
import { WebSocketService, WebSocketEvent } from './services/WebSocketService';
import type { WebSocketMessage } from './services/WebSocketService';
import { AudioService, AudioEvent } from './services/AudioService';
import type { AudioStats } from './services/AudioService';
import './App.css';

// 配置常數
const DEFAULT_ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhY2Nlc3NfdXVpZCI6IjQ5YjI0ODFiLTA3YzgtNDA4MC1iMzFkLTRlNDZlNGI3YTQwMCIsImFjY291bnRfaWQiOiJhc2hpX2FkbWluIiwiYXVkIjoiIiwiYXV0aG9yaXplZCI6dHJ1ZSwiYXpwIjoiIiwiZXhwIjoxNzU1MTM1ODM3LCJpYXQiOjE3NTUwNDk0MzcsImlzcyI6IiIsImxhc3RfdXBkYXRlZF9hdCI6IjIwMjUtMDgtMTNUMDE6NDM6NTdaIiwib3JnX2lkIjoiZGQ0ZThiYTYtNGYyMS00NjQ4LTg3NTAtNWU2ODc3OTA0MTA3Iiwib3JnX3VzZXJfaWQiOiI2NjA4ZDA5NS0yMTcxLTQyZDMtYWMzMC0wY2NjZDgwMjNkZDQiLCJvcmlnaW5hbF90b2tlbiI6ImV5SmhiR2NpT2lKSVV6STFOaUlzSW5SNWNDSTZJa3BYVkNKOS5leUpoWTJObGMzTmZkWFZwWkNJNklqQmhPVFExTm1SaUxXVTVZV0l0TkdSa09TMDRNakJrTFRWaU5HUmhOMkUzWmpZeE1pSXNJbUZqWTI5MWJuUWlPaUpoYzJocFgyRmtiV2x1SWl3aVlXTmpiM1Z1ZEY5cFpDSTZJbUZ6YUdsZllXUnRhVzRpTENKaGRXUWlPaUlpTENKaGRYUm9iM0pwZW1Wa0lqcDBjblZsTENKaGVuQWlPaUlpTENKbGVIQWlPakUzTlRVeE16VTRNemNzSW1acGNtVmlZWE5sWDNWMWFXUWlPaUlpTENKcFlYUWlPakUzTlRVd05EazBNemNzSW1semN5STZJaUlzSW05eVoxOTFjMlZ5WDJsa0lqb2lOall3T0dRd09UVXRNakUzTVMwME1tUXpMV0ZqTXpBdE1HTmpZMlE0TURJelpHUTBJaXdpYzNWaUlqb2lJbjAuT3RyQk9uRllScGd3MTBReXFGR3VRWWx6UEt6Q21IUTZkMERLNUhINWp5MCIsIm9yaWdpbmFsX3Rva2VuX3JlZiI6IndyYXBwZWQiLCJyb2xlIjoi566h55CG5ZOhIiwic3ViIjoiIiwidXNlcm5hbWUiOiJhc2hpX2FkbWluIiwid3JhcHBlZF9hdCI6MTc1NTA0OTQzN30.72P61PiDWkWtwqbKlPZLZTz_YUbB7VOIEC_EhyqAIhg';
const DEFAULT_WS_URL = 'wss://api.securemeet.ai-amaze.com';

interface TranscriptionResult {
  id: string;
  text: string;
  isFinal: boolean;
  timestamp: Date;
  sessionId?: string;
  confidence?: number;
}

function App() {
  // 基本狀態
  const [wsUrl, setWsUrl] = useState(DEFAULT_WS_URL);
  const [accessToken, setAccessToken] = useState(DEFAULT_ACCESS_TOKEN);
  const [scheduleMeetingId, setScheduleMeetingId] = useState('');
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [status, setStatus] = useState('準備就緒');
  const [vadActive, setVadActive] = useState(false);

  // 連線狀態
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [reconnectSeconds, setReconnectSeconds] = useState<number | null>(null);

  // 服務實例
  const [webSocketService] = useState(() => new WebSocketService({
    reconnectInterval: 5000,
    maxReconnectAttempts: 5,
    heartbeatInterval: 30000
  }));
  const [audioService] = useState(() => new AudioService({
    sampleRate: 16000,
    channelCount: 1,
    echoCancellation: true,
    noiseSuppression: true,
    timeslice: 100
  }));

  // 音頻狀態
  const [audioStats, setAudioStats] = useState<AudioStats>({
    bytesPerSecond: 0,
    totalBytes: 0,
    duration: 0,
    isRecording: false
  });

  // 轉錄結果
  const [transcriptionResults, setTranscriptionResults] = useState<TranscriptionResult[]>([]);
  const transcriptionContainerRef = useRef<HTMLDivElement>(null);

  // WebSocket 事件處理
  const handleWebSocketConnect = useCallback(() => {
    setIsConnected(true);
    setIsConnecting(false);
    setIsReconnecting(false);
    setReconnectSeconds(null);
    setStatus('✅ 已連接到伺服器，會議準備就緒');
    console.log('✅ WebSocket 連線成功');
    
    // 發送認證訊息
    if (accessToken) {
      webSocketService.authenticate(accessToken, scheduleMeetingId);
    }
  }, [webSocketService, accessToken, scheduleMeetingId]);

  const handleWebSocketDisconnect = useCallback(() => {
    setIsConnected(false);
    setIsConnecting(false);
    setStatus('連線中斷，正在重新連接...');
    console.log('❌ 會議連線中斷');
    
    // 如果正在錄音且發生斷線，停止錄音
    if (audioStats.isRecording) {
      console.log('由於 WebSocket 斷線，停止錄音');
      audioService.stopRecording();
    }

    // 開始重連倒計時
    startReconnectCountdown();
  }, [audioStats.isRecording, audioService]);

  const handleWebSocketError = useCallback((error: string) => {
    setIsConnecting(false);
    setStatus(`錯誤: ${error}`);
    console.error('WebSocket 錯誤:', error);
    
    // 如果正在錄音且發生錯誤，停止錄音
    if (audioStats.isRecording) {
      console.log('由於 WebSocket 錯誤，停止錄音');
      audioService.stopRecording();
    }
  }, [audioStats.isRecording, audioService]);

  // 重連倒計時
  const startReconnectCountdown = useCallback(() => {
    let seconds = 5;
    setReconnectSeconds(seconds);
    setIsReconnecting(true);

    const countdown = setInterval(() => {
      seconds--;
      setReconnectSeconds(seconds);
      
      if (seconds <= 0) {
        clearInterval(countdown);
        setReconnectSeconds(null);
        // 嘗試重連
        if (!isConnected) {
          connectWebSocket();
        }
      }
    }, 1000);
  }, [isConnected]);

  // WebSocket 訊息處理
  const handleWebSocketMessage = useCallback((data: any) => {
    // 解析 JSON 格式訊息
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        console.error('解析 WebSocket 訊息失敗');
        return;
      }
    }

    console.log('收到 WebSocket 訊息:', data);

    switch (data.type) {
      case 'recording_started':
        setStatus('錄音已開始');
        break;

      case 'recording_stopped':
        setStatus('錄音已停止，檔案已儲存');
        if (data.fileUrl) {
          setStatus(`錄音完成！檔案大小: ${formatFileSize(data.fileSize)}, 時長: ${formatDuration(data.duration)}`);
        }
        break;

      case 'ready':
        setStatus(data.message || '已準備就緒');
        break;

      case 'partial':
        addTranscriptionResult(data.text, false, data.sessionId);
        break;

      case 'final':
        addTranscriptionResult(data.text, true, data.sessionId, data.results?.confidence);
        break;

      case 'info':
        if (data.message && data.message.includes('開始檢測到語音')) {
          setVadActive(true);
        } else if (data.message && data.message.includes('語音結束')) {
          setVadActive(false);
        }
        break;

      case 'recognition_result':
        if (data.message && data.message.trim()) {
          addTranscriptionResult(data.message, data.is_final, data.msgID || data.sessionId);
        }
        break;

      case 'error':
        console.error('WebSocket 錯誤:', data.message);
        setStatus(`錯誤: ${data.message}`);
        break;

      case 'warning':
        console.warn('系統警告:', data.message);
        setStatus(data.message || '系統警告');
        break;

      case 'pong':
        console.log('收到伺服器心跳回應');
        break;

      default:
        // 處理其他格式的語音識別結果
        if (data.result || data.transcript) {
          if (data.result && data.result.transcript) {
            addTranscriptionResult(data.result.transcript, data.result.is_final);
          }
        }
        break;
    }
  }, []);

  // 添加轉錄結果
  const addTranscriptionResult = useCallback((text: string, isFinal: boolean, sessionId?: string, confidence?: number) => {
    if (!text || !text.trim()) return;

    const newResult: TranscriptionResult = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      text: text.trim(),
      isFinal,
      timestamp: new Date(),
      sessionId: sessionId || currentSessionId,
      confidence
    };

    setTranscriptionResults(prev => {
      // 如果是部分結果，替換最後一個部分結果
      if (!isFinal) {
        const lastIndex = prev.length - 1;
        if (lastIndex >= 0 && !prev[lastIndex].isFinal && prev[lastIndex].sessionId === sessionId) {
          const updated = [...prev];
          updated[lastIndex] = newResult;
          return updated;
        }
      }

      // 添加新結果
      const updated = [...prev, newResult];
      
      // 限制最大結果數量
      if (updated.length > 100) {
        return updated.slice(-100);
      }
      
      return updated;
    });

    // 自動滾動到底部
    setTimeout(() => {
      if (transcriptionContainerRef.current) {
        transcriptionContainerRef.current.scrollTop = transcriptionContainerRef.current.scrollHeight;
      }
    }, 100);
  }, [currentSessionId]);

  // 設置 WebSocket 事件監聽器
  useEffect(() => {
    webSocketService.on(WebSocketEvent.CONNECT, handleWebSocketConnect);
    webSocketService.on(WebSocketEvent.DISCONNECT, handleWebSocketDisconnect);
    webSocketService.on(WebSocketEvent.ERROR, handleWebSocketError);
    webSocketService.on(WebSocketEvent.MESSAGE, handleWebSocketMessage);

    return () => {
      webSocketService.off(WebSocketEvent.CONNECT, handleWebSocketConnect);
      webSocketService.off(WebSocketEvent.DISCONNECT, handleWebSocketDisconnect);
      webSocketService.off(WebSocketEvent.ERROR, handleWebSocketError);
      webSocketService.off(WebSocketEvent.MESSAGE, handleWebSocketMessage);
    };
  }, [webSocketService, handleWebSocketConnect, handleWebSocketDisconnect, handleWebSocketError, handleWebSocketMessage]);

  // 音頻事件處理
  useEffect(() => {
    const handleDataAvailable = (data: Blob | Int16Array) => {
      // 透過 WebSocket 發送音頻數據
      if (webSocketService.isActive()) {
        webSocketService.sendBinary(data);
      }
    };

    const handleStatusChange = (_status: string, stats?: AudioStats) => {
      if (stats) {
        setAudioStats(stats);
      }
    };

    const handleError = (error: string) => {
      setStatus(`音頻錯誤: ${error}`);
      console.error('音頻錯誤:', error);
    };

    audioService.on(AudioEvent.DATA_AVAILABLE, handleDataAvailable);
    audioService.on(AudioEvent.STATUS_CHANGE, handleStatusChange);
    audioService.on(AudioEvent.ERROR, handleError);

    return () => {
      audioService.off(AudioEvent.DATA_AVAILABLE, handleDataAvailable);
      audioService.off(AudioEvent.STATUS_CHANGE, handleStatusChange);
      audioService.off(AudioEvent.ERROR, handleError);
    };
  }, [audioService, webSocketService]);

  // 連線管理
  const connectWebSocket = useCallback(async () => {
    if (!wsUrl.trim() || !accessToken.trim()) {
      setStatus('請先輸入 WebSocket 網址和 Access Token');
      return;
    }

    setIsConnecting(true);
    setIsReconnecting(false);
    setReconnectSeconds(null);
    
    try {
      const authenticatedUrl = webSocketService.buildAuthenticatedUrl(wsUrl, accessToken, scheduleMeetingId);
      webSocketService.connect(authenticatedUrl);
      
      // 等待連線建立（最多10秒）
      await new Promise((resolve, reject) => {
        const checkConnection = () => {
          if (webSocketService.isActive()) {
            resolve(true);
          } else {
            setTimeout(checkConnection, 100);
          }
        };

        setTimeout(() => {
          if (!webSocketService.isActive()) {
            reject(new Error('WebSocket 連接超時'));
          }
        }, 10000);

        checkConnection();
      });

    } catch (error) {
      console.error('連線失敗:', error);
      setStatus(`連線失敗: ${error}`);
      setIsConnecting(false);
    }
  }, [wsUrl, accessToken, scheduleMeetingId, webSocketService]);

  const disconnectWebSocket = useCallback(() => {
    // 發送斷線通知
    if (webSocketService.isActive()) {
      const disconnectMessage: WebSocketMessage = {
        type: 'disconnect',
        reason: 'user_disconnect',
        timestamp: new Date().toISOString()
      };
      webSocketService.sendMessage(disconnectMessage);
    }
    
    webSocketService.disconnect();
    setIsConnected(false);
    setIsConnecting(false);
    setIsReconnecting(false);
    setReconnectSeconds(null);
    setStatus('已斷開連線');
  }, [webSocketService]);

  // 錄音管理
  const startRecording = useCallback(async () => {
    if (!isConnected) {
      setStatus('請先建立 WebSocket 連線');
      return;
    }

    try {
      // 生成新的 session ID
      const sessionId = generateId(16);
      setCurrentSessionId(sessionId);

      // 發送開始錄音訊息
      const success = webSocketService.startRecording(sessionId);
      console.log('success',success);
      if (!success) {
        setStatus('發送開始錄音訊息失敗');
        return;
      }

      // 開始音頻錄音
      const audioSuccess = await audioService.startRecording();
      if (!audioSuccess) {
        setStatus('開始錄音失敗');
        return;
      }

      setStatus('錄音已開始');
    } catch (error) {
      console.error('開始錄音失敗:', error);
      setStatus(`開始錄音失敗: ${error}`);
    }
  }, [isConnected, webSocketService, audioService]);


  const stopRecording = useCallback(() => {
    try {
      // 發送停止錄音訊息
      if (currentSessionId && webSocketService.isActive()) {
        webSocketService.stopRecording(currentSessionId);
      }

      // 停止音頻錄音
      audioService.stopRecording();
      setStatus('錄音已停止');
    } catch (error) {
      console.error('停止錄音失敗:', error);
      setStatus(`停止錄音失敗: ${error}`);
    }
  }, [currentSessionId, webSocketService, audioService]);

  // 清理資源
  useEffect(() => {
    return () => {
      audioService.stopRecording();
      webSocketService.disconnect();
      audioService.removeAllListeners();
      webSocketService.removeAllListeners();
    };
  }, [audioService, webSocketService]);

  // 獲取連線狀態樣式
  const getConnectionStatus = () => {
    if (isConnected) return { text: '已連線', class: 'status-connected' };
    if (isConnecting || isReconnecting) return { text: '連線中', class: 'status-connecting' };
    return { text: '已中斷', class: 'status-disconnected' };
  };

  const connectionStatus = getConnectionStatus();

  return (
    <div className="container">
      {/* 標題 */}
      <div className="text-center mb-20">
        <h1 style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '8px' }}>
          SecureMeet 即時會議系統
        </h1>
        <p style={{ color: '#666' }}>WebSocket 音頻錄製與語音識別</p>
      </div>

      {/* 主要內容 */}
      <div className="grid grid-cols-2">
        {/* 左側控制面板 */}
        <div style={{ paddingRight: '10px' }}>
      {/* WebSocket 連線設定 */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">🔧 連線設定</h2>
            </div>
            <div className="card-content">
              <label className="label">WebSocket URL</label>
          <input
            type="text"
                className="input"
                placeholder="wss://api.securemeet.ai-amaze.com"
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
                disabled={isConnected}
              />
              
              <label className="label">Access Token</label>
              <input
                type="password"
                className="input"
                placeholder="輸入存取權杖"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                disabled={isConnected}
              />
              
              <label className="label">會議 ID (可選)</label>
              <input
                type="text"
                className="input"
                placeholder="輸入會議 ID"
                value={scheduleMeetingId}
                onChange={(e) => setScheduleMeetingId(e.target.value)}
            disabled={isConnected}
          />

          <button
            onClick={isConnected ? disconnectWebSocket : connectWebSocket}
                disabled={isConnecting}
                className={`button ${isConnected ? 'button-destructive' : ''}`}
                style={{ width: '100%' }}
              >
                {isConnecting ? '連線中...' : isConnected ? '中斷連線' : '建立連線'}
          </button>
        </div>
          </div>

          {/* 連線狀態 */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">📡 連線狀態</h2>
            </div>
            <div className="card-content">
              <div className={`status-indicator ${connectionStatus.class}`}>
                <span className={`status-dot ${(isConnecting || isReconnecting) ? 'pulse' : ''}`}></span>
                {connectionStatus.text}
              </div>
              
              {isReconnecting && reconnectSeconds !== null && (
                <div style={{ marginTop: '10px', fontSize: '14px', color: '#007bff' }}>
                  {reconnectSeconds > 0 ? `${reconnectSeconds} 秒後自動重連` : '正在重連...'}
                </div>
              )}

              {audioStats.isRecording && (
                <div style={{ marginTop: '10px' }}>
                  <div className="status-indicator" style={{ backgroundColor: '#f8d7da', color: '#721c24' }}>
                    <span className="status-dot pulse" style={{ backgroundColor: '#dc3545' }}></span>
                    正在錄音
                  </div>
                </div>
              )}

              {vadActive && (
                <div style={{ marginTop: '10px' }}>
                  <div className="status-indicator status-connected">
                    <span className="status-dot pulse"></span>
                    檢測到語音
                  </div>
                </div>
              )}
        </div>
      </div>

      {/* 錄音控制 */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">🎤 錄音控制</h2>
            </div>
            <div className="card-content">
              <div className="text-center">
        <button
                  onClick={audioStats.isRecording ? stopRecording : startRecording}
          disabled={!isConnected}
                  className={`button button-large ${audioStats.isRecording ? 'button-destructive recording-button active' : ''}`}
                >
                  {audioStats.isRecording ? '⏹️' : '🎤'}
        </button>
                
                <div style={{ marginTop: '15px' }}>
                  <p style={{ fontWeight: '500' }}>
                    {audioStats.isRecording ? '正在錄音' : '點擊開始錄音'}
                  </p>
                </div>

        {!isConnected && (
                  <p className="text-small" style={{ marginTop: '10px', color: '#666' }}>
            請先建立 WebSocket 連線
          </p>
        )}
      </div>
            </div>
          </div>

          {/* 錄音統計 */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">📊 錄音統計</h2>
            </div>
            <div className="card-content">
              <div className="stats-grid">
                <div className="stat-item">
                  <div className="stat-label">錄音時長</div>
                  <div className="stat-value">{formatDuration(audioStats.duration)}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">總傳輸量</div>
                  <div className="stat-value">{formatFileSize(audioStats.totalBytes)}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">傳輸速度</div>
                  <div className="stat-value">{formatFileSize(audioStats.bytesPerSecond)}/s</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 右側語音識別結果 */}
        <div style={{ paddingLeft: '10px' }}>
          <div className="card">
            <div className="card-header">
              <div className="flex-between">
                <h2 className="card-title">🎯 語音識別結果</h2>
                <button
                  className="button"
                  onClick={() => setTranscriptionResults([])}
                  disabled={transcriptionResults.length === 0}
                  style={{ padding: '5px 10px', fontSize: '12px' }}
                >
                  清除
                </button>
              </div>
            </div>
            <div className="card-content" style={{ padding: '0' }}>
              <div 
                ref={transcriptionContainerRef}
                className="transcription-container"
              >
                {transcriptionResults.length === 0 ? (
                  <div className="text-center" style={{ padding: '40px', color: '#666' }}>
                    暫無語音識別結果
                  </div>
                ) : (
                  transcriptionResults.map((result) => (
                    <div
                      key={result.id}
                      className={`transcription-item ${result.isFinal ? 'final' : 'partial'}`}
                    >
                      <div className="transcription-text">
                        {result.text}
                      </div>
                      <div className="transcription-meta">
                        <span>{result.isFinal ? '最終' : '部分'}</span>
                        <span>{formatTimestamp(result.timestamp)}</span>
                        {result.confidence && (
                          <span>信心度: {Math.round(result.confidence * 100)}%</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
          </div>
          </div>
        </div>
      </div>

      {/* 狀態列 */}
      <div className="card">
        <div className="card-content" style={{ padding: '15px' }}>
          <div className="flex-between">
            <div className="flex flex-gap">
              <div className={`status-indicator ${connectionStatus.class}`} style={{ fontSize: '12px' }}>
                <span className={`status-dot ${(isConnecting || isReconnecting) ? 'pulse' : ''}`}></span>
                {connectionStatus.text}
              </div>
              {audioStats.isRecording && (
                <div className="status-indicator" style={{ backgroundColor: '#f8d7da', color: '#721c24', fontSize: '12px' }}>
                  <span className="status-dot pulse" style={{ backgroundColor: '#dc3545' }}></span>
                  錄音中
                </div>
              )}
            </div>
            <div className="text-small">{status}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;