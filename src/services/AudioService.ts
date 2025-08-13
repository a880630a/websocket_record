export const AudioEvent = {
  RECORDING_STARTED: 'recording_started',
  RECORDING_STOPPED: 'recording_stopped',
  DATA_AVAILABLE: 'data_available',
  ERROR: 'error',
  STATUS_CHANGE: 'status_change'
} as const;

export type AudioEvent = typeof AudioEvent[keyof typeof AudioEvent];

export interface AudioConfig {
  sampleRate?: number;
  channelCount?: number;
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
  mimeType?: string;
  timeslice?: number;
}

export interface AudioStats {
  bytesPerSecond: number;
  totalBytes: number;
  duration: number;
  isRecording: boolean;
}

type EventListener = (...args: any[]) => void;

export class AudioService {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private listeners: Map<string, EventListener[]> = new Map();
  private stats: AudioStats = {
    bytesPerSecond: 0,
    totalBytes: 0,
    duration: 0,
    isRecording: false
  };
  private startTime: number = 0;
  private statsInterval: number | null = null;
  private config: AudioConfig;
  private audioContext: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  constructor(config: AudioConfig = {}) {
    this.config = {
      sampleRate: 16000,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      mimeType: 'audio/webm;codecs=opus',
      timeslice: 100,
      ...config
    };
  }

  async requestMicrophonePermission(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      return true;
    } catch (error) {
      console.error('麥克風權限請求失敗:', error);
      this.emit(AudioEvent.ERROR, '無法獲取麥克風權限，請檢查瀏覽器設置');
      return false;
    }
  }

  async startRecording(onDataCallback?: (data: Blob | Int16Array) => void): Promise<boolean> {
    console.log('startRecording==========');
    try {
      // 檢查是否已在錄音
      if (this.isRecording()) {
        console.warn('已在錄音中');
        return false;
      }

      // 獲取媒體流
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: this.config.sampleRate,
          channelCount: this.config.channelCount,
          echoCancellation: this.config.echoCancellation,
          noiseSuppression: this.config.noiseSuppression,
          autoGainControl: this.config.autoGainControl
        }
      });

      // 創建 AudioContext 處理原始音頻數據
      this.audioContext = new AudioContext({
        sampleRate: this.config.sampleRate
      });

      // 等待 AudioContext 啟動
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      // 創建音頻源
      this.source = this.audioContext.createMediaStreamSource(this.stream);

      // 創建 ScriptProcessorNode 來處理音頻數據
      const bufferSize = 4096;
      const processor = this.audioContext.createScriptProcessor(bufferSize, 1, 1);
      
      processor.onaudioprocess = (event) => {
        const inputBuffer = event.inputBuffer;
        const inputData = inputBuffer.getChannelData(0);
        
        // 將 Float32Array 轉換為 Int16Array (PCM 16-bit)
        const pcmData = this.convertFloat32ToInt16(inputData);
        
        // 更新統計資料
        this.updateStats(pcmData.byteLength);
        
        // 發送 PCM 數據
        this.emit(AudioEvent.DATA_AVAILABLE, pcmData);
        
        // 如果有回調函數，執行它
        if (onDataCallback) {
          onDataCallback(pcmData);
        }
      };

      // 連接音頻節點
      this.source.connect(processor);
      processor.connect(this.audioContext.destination);

      // 設置錄音狀態
      this.resetStats();
      this.startTime = Date.now();
      this.stats.isRecording = true;
      
      this.emit(AudioEvent.RECORDING_STARTED);
      this.emit(AudioEvent.STATUS_CHANGE, 'recording');
      this.startStatsUpdater();

      return true;

    } catch (error) {
      console.log('startRecording==========error');
      console.error('開始錄音失敗:', error);
      this.emit(AudioEvent.ERROR, `開始錄音失敗: ${error}`);
      return false;
    }
  }

  // 將 Float32Array 轉換為 Int16Array (PCM 16-bit)
  private convertFloat32ToInt16(float32Array: Float32Array): Int16Array {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      // 將浮點數 (-1.0 到 1.0) 轉換為 16-bit 整數 (-32768 到 32767)
      const sample = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
    }
    return int16Array;
  }

  stopRecording(): boolean {
    try {
      // 停止 AudioContext 相關資源
      if (this.source) {
        this.source.disconnect();
        this.source = null;
      }

      if (this.workletNode) {
        this.workletNode.disconnect();
        this.workletNode = null;
      }

      if (this.audioContext) {
        this.audioContext.close();
        this.audioContext = null;
      }

      // 停止 MediaRecorder (如果有的話)
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
        this.mediaRecorder.stop();
      }

      // 停止媒體流
      if (this.stream) {
        this.stream.getTracks().forEach(track => track.stop());
        this.stream = null;
      }

      // 更新狀態
      this.stats.isRecording = false;
      this.emit(AudioEvent.RECORDING_STOPPED, this.stats);
      this.emit(AudioEvent.STATUS_CHANGE, 'stopped');
      this.stopStatsUpdater();
      
      return true;
    } catch (error) {
      console.error('停止錄音失敗:', error);
      this.emit(AudioEvent.ERROR, `停止錄音失敗: ${error}`);
      return false;
    }
  }

  pauseRecording(): boolean {
    try {
      if (this.mediaRecorder && this.isRecording()) {
        this.mediaRecorder.pause();
        this.emit(AudioEvent.STATUS_CHANGE, 'paused');
        return true;
      }
      return false;
    } catch (error) {
      console.error('暫停錄音失敗:', error);
      this.emit(AudioEvent.ERROR, `暫停錄音失敗: ${error}`);
      return false;
    }
  }

  resumeRecording(): boolean {
    try {
      if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
        this.mediaRecorder.resume();
        this.emit(AudioEvent.STATUS_CHANGE, 'recording');
        return true;
      }
      return false;
    } catch (error) {
      console.error('恢復錄音失敗:', error);
      this.emit(AudioEvent.ERROR, `恢復錄音失敗: ${error}`);
      return false;
    }
  }

  isRecording(): boolean {
    return this.stats.isRecording;
  }

  isPaused(): boolean {
    return this.mediaRecorder !== null && this.mediaRecorder.state === 'paused';
  }

  getStats(): AudioStats {
    return { ...this.stats };
  }

  getConfig(): AudioConfig {
    return { ...this.config };
  }

  updateConfig(newConfig: Partial<AudioConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  private resetStats(): void {
    this.stats = {
      bytesPerSecond: 0,
      totalBytes: 0,
      duration: 0,
      isRecording: false
    };
  }

  private updateStats(bytesAdded: number): void {
    this.stats.totalBytes += bytesAdded;
    const currentTime = Date.now();
    const duration = (currentTime - this.startTime) / 1000;
    this.stats.duration = duration;
    this.stats.bytesPerSecond = duration > 0 ? this.stats.totalBytes / duration : 0;
  }

  private startStatsUpdater(): void {
    this.stopStatsUpdater();
    this.statsInterval = setInterval(() => {
      const currentTime = Date.now();
      const duration = (currentTime - this.startTime) / 1000;
      this.stats.duration = duration;
      this.emit(AudioEvent.STATUS_CHANGE, 'recording', this.stats);
    }, 1000);
  }

  private stopStatsUpdater(): void {
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
  }

  // 事件管理
  on(event: AudioEvent, listener: EventListener): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
  }

  off(event: AudioEvent, listener: EventListener): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      const index = listeners.indexOf(listener);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  removeAllListeners(event?: AudioEvent): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  private emit(event: AudioEvent, ...args: any[]): void {
    const listeners = this.listeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          listener(...args);
        } catch (error) {
          console.error(`音頻事件監聽器執行錯誤 (${event}):`, error);
        }
      });
    }
  }

  // 工具方法
  static formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  static formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    } else {
      return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }
  }

  // 獲取可用的音頻設備
  static async getAudioDevices(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'audioinput');
    } catch (error) {
      console.error('獲取音頻設備失敗:', error);
      return [];
    }
  }

  // 檢查瀏覽器支持
  static checkBrowserSupport(): { supported: boolean; message: string } {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        supported: false,
        message: '您的瀏覽器不支持媒體錄製功能'
      };
    }

    if (!window.MediaRecorder) {
      return {
        supported: false,
        message: '您的瀏覽器不支持 MediaRecorder API'
      };
    }

    return {
      supported: true,
      message: '瀏覽器支持音頻錄製功能'
    };
  }
}
