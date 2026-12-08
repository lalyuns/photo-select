# 照片篩選小助手

用鍵盤快速把照片分到不同資料夾的網頁工具。照片只在自己的電腦上處理，原檔不動。

- 網站：https://lalyuns.github.io/photo-select/
- 需要 Chrome 或 Edge

## 開發

```bash
npm install
npm run dev     # http://localhost:5173/photo-select/
npm run build   # push 前一定要過
```

push 到 `main` 後，GitHub Actions 會自動部署。

## 規則

1. 畫面不直接呼叫檔案 API，一律透過 `PhotoSource`／`ArchiveTarget`。
2. 快捷鍵存 `event.code`，判斷按鍵用 `src/config/keys.ts` 的 `resolveKey()`。
3. 顯示照片一律經過 `src/sources/imageBlob.ts`，HEIC 才顯示得出來。
4. 顏色、圓角、字級用 `src/styles/tokens.css` 的變數；CSS 不手寫 `-webkit-` 前綴。
5. 只刪我們自己放的複本，永遠不碰原始照片資料夾。
6. `public/` 新增的檔案會自動加進離線清單（`_` 開頭的不會）。

## 首頁標題字

霞鶩文楷 TC 粗體，只切出標題那幾個字。改標題要重切：

```bash
pip install fonttools brotli
pyftsubset LXGWWenKaiTC-Bold.ttf --text=照片篩選小助手 --flavor=woff2 --output-file=src/styles/fonts/title-wenkai.woff2
```

字型檔在 github.com/lxgw/LxgwWenkaiTC。
