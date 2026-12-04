import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** public/ 底下要一起離線保存的檔案（_big 是本機測試用的大照片，不放） */
function publicFiles(dir = 'public'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name.startsWith('_') || name.startsWith('.')) return []
    return statSync(path).isDirectory() ? publicFiles(path) : [relative('public', path).split('\\').join('/')]
  })
}

/**
 * 產生 dist/sw.js（老師回饋 1：做成可以離線打開的 App）。
 * 把這次 build 出來的檔名填進 pwa/sw.js 範本，每次 build 版本號都不同，舊快取會被清掉。
 */
function serviceWorker(): Plugin {
  return {
    name: 'photo-select-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      // HEIC 解碼器（約 2 MB）不預先下載：第一次遇到 HEIC 才載入，之後一樣會存進快取、離線可用
      const files = ['./', ...Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html' && !/heic/i.test(f)), ...publicFiles()]
      const source = readFileSync('pwa/sw.js', 'utf8')
        .replace('__VERSION__', Date.now().toString(36))
        .replace('__PRECACHE__', JSON.stringify(files))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  base: '/photo-select/',
})
