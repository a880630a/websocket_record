export enum AudioEvent {
  RECORDING_STARTED = 'recording_started',
  RECORDING_STOPPED = 'recording_stopped',
  DATA_AVAILABLE = 'data_available',
  ERROR = 'error',
  STATUS_CHANGE = 'status_change'
}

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
  private statsInterval: NodeJS.Timeout | null = null;
  private config: AudioConfig;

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

  async startRecording(onDataCallback?: (data: Blob) => void): Promise<boolean> {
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

      // 檢查瀏覽器支持的 MIME 類型
      let mimeType = this.config.mimeType;
      if (!MediaRecorder.isTypeSupported(mimeType!)) {
        // 嘗試其他格式
        const supportedTypes = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/mpeg'
        ];
        
        mimeType = supportedTypes.find(type => MediaRecorder.isTypeSupported(type));
        if (!mimeType) {
          throw new Error('瀏覽器不支持音頻錄製');
        }
      }

      // 創建 MediaRecorder
      this.mediaRecorder = new MediaRecorder(this.stream, {
        mimeType: mimeType
      });

      // 重置統計資料
      this.resetStats();
      this.startTime = Date.now();

      // 設置事件監聽器
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.updateStats(event.data.size);
          this.emit(AudioEvent.DATA_AVAILABLE, event.data);
          
          // 如果有回調函數，執行它
          if (onDataCallback) {
            onDataCallback(event.data);
          }
        }
      };

      this.mediaRecorder.onstart = () => {
        this.stats.isRecording = true;
        this.emit(AudioEvent.RECORDING_STARTED);
        this.emit(AudioEvent.STATUS_CHANGE, 'recording');
        this.startStatsUpdater();
      };

      this.mediaRecorder.onstop = () => {
        this.stats.isRecording = false;
        this.emit(AudioEvent.RECORDING_STOPPED, this.stats);
        this.emit(AudioEvent.STATUS_CHANGE, 'stopped');
        this.stopStatsUpdater();
      };

      this.mediaRecorder.onerror = (event) => {
        this.emit(AudioEvent.ERROR, `錄音錯誤: ${event}`);
        this.emit(AudioEvent.STATUS_CHANGE, 'error');
      };

      // 開始錄音
      this.mediaRecorder.start(this.config.timeslice);
      return true;

    } catch (error) {
      console.error('開始錄音失敗:', error);
      this.emit(AudioEvent.ERROR, `開始錄音失敗: ${error}`);
      return false;
    }
  }

  stopRecording(): boolean {
    try {
      if (this.mediaRecorder && this.isRecording()) {
        this.mediaRecorder.stop();
      }

      if (this.stream) {
        this.stream.getTracks().forEach(track => track.stop());
        this.stream = null;
      }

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
    return this.mediaRecorder !== null && 
           this.mediaRecorder.state === 'recording' && 
           this.stats.isRecording;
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
