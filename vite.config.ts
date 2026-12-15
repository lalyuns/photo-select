import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function publicFiles(dir = 'public'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name.startsWith('_') || name.startsWith('.')) return []
    return statSync(path).isDirectory() ? publicFiles(path) : [relative('public', path).split('\\').join('/')]
  })
}

function serviceWorker(): Plugin {
  return {
    name: 'photo-select-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = ['./', ...Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html' && !/heic/i.test(f)), ...publicFiles().filter((f) => !f.startsWith('demo/bulk/'))]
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
