// 離線用的 Service Worker（老師回饋 1：做成可以在本機打開的 App）。
// 這個檔案是範本：npm run build 時 vite.config.ts 會填入版本號和要預先存的檔案清單，輸出成 dist/sw.js。
// 策略：
//   - 第一次打開就把整個 App（程式、圖示、示範照片）存進快取 → 之後沒網路也能開
//   - 頁面本身：先試網路（拿到新版），沒網路就用快取
//   - 其他檔案：先用快取（檔名有 hash，內容不會變）
//   - Google 字型：用快取，背景更新
// 使用者的照片從來不經過這裡：照片是直接從本機資料夾讀的，不是網路請求。
const VERSION = '__VERSION__'
const CACHE = `photo-select-${VERSION}`
const FONT_CACHE = 'photo-select-fonts'
const PRECACHE = __PRECACHE__

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // 一個檔案失敗不要讓整個安裝失敗
      Promise.all(PRECACHE.map((path) => cache.add(new URL(path, self.registration.scope)).catch(() => {}))),
    ).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('photo-select-') && k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE))
    return
  }
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request))
    return
  }
  event.respondWith(cacheFirst(request))
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put(new URL('./', self.registration.scope), response.clone())
    return response
  } catch {
    return (await cache.match(new URL('./', self.registration.scope))) ?? Response.error()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request, { ignoreSearch: true })
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) cache.put(request, response.clone())
  return response
}

async function staleWhileRevalidate(request, name) {
  const cache = await caches.open(name)
  const hit = await cache.match(request)
  const update = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone())
      return response
    })
    .catch(() => hit ?? Response.error())
  return hit ?? update
}
