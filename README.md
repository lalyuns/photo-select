# 照片篩選器

看一張、按一個鍵，照片就有了去處。用鍵盤快速把照片分到不同資料夾的網頁工具，照片只在自己的電腦上處理，不會上傳。

- 網站：https://lalyuns.github.io/photo-select/
- 需要 **Chrome 或 Edge**（要用到讀寫本機資料夾的功能）

## 功能

- 支援 JPEG、PNG、HEIC（iPhone）、HIF（Sony／Fujifilm）；HEIC 先顯示內嵌預覽，背景再解出清楚的大圖
- 按分類鍵就記錄並跳下一張；畫面邊框閃一下分類色、播放短音（可關）
- 照片超過 50 張可以分批（每批 20／30／50／100 張），每批做完有小結
- 自動識別連拍（拍攝時間＋畫面相似度，在本機算）：單按 Shift 打開整組小圖，一張張比較、分到不同類；Shift＋分類鍵整組一起分
- 檢查畫面列出還沒分類的照片，可以逐張處理，或歸檔時一起歸入「待考慮」
- 分類紀錄自動保存；之後再開同一個資料夾，可以接著整理或修改分類
- 書籤：整理時按 B 標記目前這張，下次開同一個資料夾可以「從書籤開始」
- 再次歸檔是「同步」：改了分類的照片，複本會從舊分類資料夾搬到新的；原始照片永遠不動

## 安裝成 App

在 Chrome 打開網站，首頁點「安裝成 App」（或網址列右邊的安裝圖示）。
裝好後可以從 Dock／啟動台打開，獨立視窗、沒有網路也能用；用 App 開的資料夾，下次從「整理紀錄」開啟不用再選一次。

## 開發

```bash
npm install       # 第一次，或 package.json 有變動時
npm run dev       # 開發伺服器：http://localhost:5173/photo-select/
npm run build     # 檢查型別並打包，push 前一定要過
```

push 到 `main` 後，GitHub Actions 會自動部署到上面的網址。

## 文件

- [開發規則與畫面分工](docs/CONVENTIONS.md)
- [使用者測試腳本](docs/USER-TEST.md)

## 測試資料與研究模式

```bash
npm run test-data -- ~/Desktop/照片篩選器測試 300
```

產生含特殊情況（中文檔名、壞檔、RAW、同名檔）的測試資料夾。

網址加上 `?research=1` 會出現研究模式面板，可以手動記錄觀察、匯出事件紀錄（JSON）。

## 程式結構

| 資料夾 | 內容 |
|---|---|
| `src/screens/` | 五個畫面：開始、設定、整理、檢查、完成 |
| `src/components/` | 共用元件與各畫面的小元件 |
| `src/sources/` | 讀資料夾、歸檔（同步）、縮圖、預載、整理紀錄、EXIF、連拍分組 |
| `src/feedback/` | 分類提示音 |
| `src/store/` | 全 App 狀態（Zustand） |
| `src/config/` | 按鍵規則、分類顏色 |
| `src/research/` | 事件紀錄與研究模式面板 |
| `src/types/` | 型別與介面 |
| `public/manifest.webmanifest`、`public/icons/` | 安裝成 App 用的設定與圖示 |
| `pwa/sw.js` | 離線用的 Service Worker 範本（build 時產生 `dist/sw.js`） |
