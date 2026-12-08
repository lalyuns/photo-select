# 開發規則

## 資料夾

| 路徑 | 放什麼 |
|---|---|
| `src/types/` | 型別與介面（全組約定，改之前先在群組講） |
| `src/store/` | 全 App 狀態（useAppStore） |
| `src/config/` | 規則與常數（按鍵、顏色） |
| `src/sources/` | PhotoSource / ArchiveTarget 的實作（Mock、真資料夾） |
| `src/components/ui/` | 共用小元件（按鈕、按鍵小方塊、對話框、圖示） |
| `src/components/` | 共用大元件（Ambient 背景） |
| `src/hooks/` | 共用的 React hook（usePhotoUrl） |
| `src/screens/` | 各畫面，一個畫面一個檔案 |
| `src/research/` | 事件紀錄、研究模式面板（使用者測試用） |
| `src/feedback/` | 分類提示音（Web Audio，不用音檔） |
| `src/heic/` | HEIC／HIF 解碼（libheif WebAssembly，在 Web Worker 裡跑） |
| `pwa/` | Service Worker 範本；`npm run build` 時填入檔案清單，輸出 `dist/sw.js` |
| `public/icons/` | App 圖示（192、512、maskable、apple-touch） |
| `scripts/` | 開發用的小工具，例如 `npm run test-data` |

## 畫面分工

`src/App.tsx` 只負責依 `screen` 切換畫面，**各軌道不用改它**，只改自己的畫面檔：

| 檔案 | 畫面 | Figma | 負責 |
|---|---|---|---|
| `StartScreen.tsx` | A 開始・選相冊 | 01 | 已完成 |
| `SetupScreen.tsx` | B 分類設定 | 02、03 | 已完成（軌道 C） |
| `SortScreen.tsx` | C 連續整理 | 04～10 | 已完成（軌道 B） |
| `ReviewScreen.tsx` | D 檢查結果 | 11、12 | 已完成（軌道 D） |
| `DoneScreen.tsx` | 完成 | 13 | 已完成（軌道 D） |

五個畫面都已完成。

## 命名

- 元件檔：大寫開頭，`SortScreen.tsx`
- 其他檔：小寫開頭，`keys.ts`
- 只引入型別時用 `import type`

## 一定要遵守

1. **畫面元件不直接呼叫 Chrome 檔案 API**（`showDirectoryPicker` 等），一律透過 `PhotoSource` / `ArchiveTarget`。
2. **快捷鍵一律存 `event.code`**，判斷按鍵一律用 `src/config/keys.ts` 的 `resolveKey()`。
3. **保留鍵**：空白鍵、方向鍵、Esc、Z、?、Enter、Tab、Delete 不能指定給分類。
4. **分類鍵只允許 A–Z、0–9**；數字鍵盤視同上排數字。
5. 測試用 **Chrome**。Brave 預設關閉檔案存取功能。
6. CSS **不要手寫 `-webkit-` 前綴**（例如 `-webkit-backdrop-filter`）。打包工具會自動加，手寫反而會讓 Chrome 的版本被刪掉。
7. 顏色、圓角、字級一律用 `src/styles/tokens.css` 的變數，不寫死數字。
8. 新功能如果跟 H1～H7 有關，記得用 `logEvent()` 記下來（見 `src/research/eventLog.ts`）。**不要記檔名或資料夾名稱**。
9. **只刪我們自己放的複本**：再次歸檔搬移時，`removeCopy()` 先確認檔案大小跟原檔一樣才刪；永遠不碰原始照片資料夾。
10. 整理紀錄（`src/sources/records.ts`）用「檔名＋大小＋修改時間」認照片；資料夾 handle 只在安裝成 App 時才存（一般分頁存 handle 在無痕視窗可能當掉）。
11. Service Worker 只在 `npm run build` 的版本註冊，開發時不會有快取問題。`public/` 新增的檔案會自動加進離線清單（`_` 開頭的不會）。
12. 要顯示照片一律經過 `src/sources/imageBlob.ts`（quickBlob／fullBlob／thumbBlob），不要直接把 File 丟給 `<img>` 或 `createImageBitmap`，否則 HEIC 會顯示不出來。

## 分支與上傳

- `main` 隨時都要能正常部署，不直接在 `main` 上開發。
- 每個功能開一條分支：`feature/<軌道>-<功能>`，例如 `feature/b2-keyboard`。
- 上傳前一定先跑 `npm run build`，通過才 push。
- 完成後在 GitHub 開 Pull Request，至少一位組員看過再合併。

## Commit 訊息

英文動詞開頭，說明做了什麼：

- `Add category settings screen`
- `Fix undo after reassign`

## 首頁標題字

標題用霞鶩文楷 TC 粗體，只切出標題那幾個字（`src/styles/fonts/title-wenkai.woff2`）。改標題時要重切，不然新字會變回系統字：

```bash
pip install fonttools brotli
# 字型檔：github.com/lxgw/LxgwWenkaiTC 的 LXGWWenKaiTC-Bold.ttf
pyftsubset LXGWWenKaiTC-Bold.ttf --text=照片篩選小助手 --flavor=woff2 --output-file=src/styles/fonts/title-wenkai.woff2
```
