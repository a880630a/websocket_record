# SecureMeet 即時會議系統使用說明

## 概述

這是一個基於 WebSocket 的即時會議系統，支持音頻錄製、語音識別和即時轉錄功能。系統已整合您提供的 access token，可以直接連接到 SecureMeet 服務器。

## 功能特點

- ✅ WebSocket 即時連線與斷線重連
- ✅ 音頻錄製與串流傳輸
- ✅ 語音識別與即時轉錄
- ✅ 連線狀態監控與警告
- ✅ 現代化響應式 UI 設計
- ✅ 心跳機制保持連線穩定
- ✅ 自動重連與錯誤處理

## 使用步驟

### 1. 啟動應用

```bash
# 安裝依賴
pnpm install

# 啟動開發伺服器
pnpm run dev
```

### 2. 連線設定

系統已預設以下配置：

- **WebSocket URL**: `wss://api.securemeet.ai-amaze.com`
- **Access Token**: 已自動填入您提供的 token
- **會議 ID**: 可選，根據需要填入

### 3. 建立連線

1. 確認連線設定無誤
2. 點擊「建立連線」按鈕
3. 等待連線狀態顯示為「已連線」

### 4. 開始錄音

1. 確保已建立 WebSocket 連線
2. 點擊大的圓形錄音按鈕
3. 授權瀏覽器使用麥克風權限
4. 開始說話，系統將即時顯示語音識別結果

### 5. 查看結果

- **部分結果**: 顯示為虛線邊框，表示正在識別中
- **最終結果**: 顯示為實線邊框，表示識別完成
- **統計資訊**: 右側面板顯示錄音時長、傳輸量等資訊

## 介面說明

### 左側控制面板

#### 連線設定
- WebSocket URL 輸入框
- Access Token 輸入框 (已預設)
- 會議 ID 輸入框 (可選)
- 連線/斷線按鈕

#### 連線狀態卡片
- 實時連線狀態指示
- 錄音狀態顯示
- 重連資訊與操作按鈕

#### 錄音控制
- 大圓形錄音按鈕
- VAD (語音活動檢測) 狀態
- 錄音狀態提示

#### 錄音統計
- 錄音時長
- 總傳輸量
- 傳輸速度

### 右側轉錄面板

#### 功能按鈕
- 👁️ 顯示/隱藏切換
- 📋 複製所有最終結果
- 💾 下載文本文件
- 🗑️ 清除所有結果

#### 結果顯示
- 每條結果包含時間戳
- 最終/部分結果標籤
- 信心度顯示 (如有)
- 說話者標識 (如有)

### 底部狀態列
- 簡潔的連線狀態指示
- 當前系統狀態訊息

## 故障排除

### 連線問題

1. **無法建立連線**
   - 檢查網路連接
   - 確認 WebSocket URL 正確
   - 檢查 Access Token 有效性

2. **連線經常中斷**
   - 檢查網路穩定性
   - 系統會自動嘗試重連
   - 可手動點擊重連按鈕

### 錄音問題

1. **無法開始錄音**
   - 確保已建立 WebSocket 連線
   - 檢查瀏覽器麥克風權限
   - 確認設備有可用的麥克風

2. **語音識別無結果**
   - 確保麥克風正常工作
   - 檢查音量是否足夠
   - 確認網路連線穩定

### 瀏覽器兼容性

- **推薦使用**: Chrome, Edge, Safari (最新版本)
- **需要權限**: 麥克風存取權限
- **需要功能**: WebSocket, MediaRecorder API

## 技術架構

### 核心服務

- **WebSocketService**: 管理 WebSocket 連線、心跳、重連
- **AudioService**: 處理音頻錄製、編碼、事件管理
- **useWebSocketManager**: 統一的連線狀態管理 Hook

### UI 組件

- **ConnectionStatus**: 連線狀態指示器
- **TranscriptionDisplay**: 語音識別結果顯示
- **DisconnectionAlert**: 斷線警告對話框

### 數據流

1. 音頻數據 → AudioService → WebSocket → 伺服器
2. 伺服器 → WebSocket → 訊息處理 → UI 更新
3. 狀態變化 → Hook 管理 → 組件重渲染

## 安全考量

- Access Token 在輸入框中會被遮蔽顯示
- 所有 WebSocket 通訊均使用 WSS 加密
- 身份認證在連線建立後立即進行
- 敏感資訊在控制台日誌中會被適當處理

## 開發說明

如需修改或擴展功能，請參考以下文件：

- `src/services/WebSocketService.ts` - WebSocket 連線管理
- `src/services/AudioService.ts` - 音頻錄製服務
- `src/hooks/useWebSocketDisconnectionAlert.ts` - 斷線檢測 Hook
- `src/components/` - UI 組件庫

## 環境變數

可在 `.env` 文件中設定：

```env
VITE_WS_URL=wss://api.securemeet.ai-amaze.com
VITE_API_URL=https://api.securemeet.ai-amaze.com
```

## 支援

如遇問題，請檢查：

1. 瀏覽器開發者工具的控制台訊息
2. 網路面板中的 WebSocket 連線狀態
3. 應用內的連線狀態指示器

---

**注意**: 請確保在安全的網路環境下使用，並妥善保管您的 Access Token。
