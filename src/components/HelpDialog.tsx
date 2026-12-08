// 快捷鍵說明（Figma「說明｜快捷鍵與原型範圍」）。首頁和整理畫面共用；分類鍵依目前設定產生。
import { useEffect } from 'react'
import { logEvent } from '../research/eventLog'
import { useAppStore } from '../store/useAppStore'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Keycap } from './ui/Keycap'
import styles from './HelpDialog.module.css'

export function HelpDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const categories = useAppStore((s) => s.categories)
  // H2：查看對照的次數
  useEffect(() => {
    if (open) logEvent('help', { screen: useAppStore.getState().screen })
  }, [open])
  return (
    <Dialog open={open} title="快捷鍵" onClose={onClose} actions={<Button onClick={onClose}>關閉</Button>}>
      <dl className={styles.keys}>
        {categories.map((c) => (
          <div key={c.id}>
            <dt><Keycap code={c.key} /></dt>
            <dd>{c.name}</dd>
          </div>
        ))}
        <div><dt><Keycap code="ShiftLeft" label="⇧" /></dt><dd>比較連拍</dd></div>
        <div><dt><Keycap code="ShiftLeft" label="⇧" /> ＋ 分類鍵</dt><dd>整組一起分</dd></div>
        <div><dt><Keycap code="ArrowLeft" /> <Keycap code="ArrowRight" /></dt><dd>切換照片</dd></div>
        <div><dt><Keycap code="KeyZ" /> 或 <Keycap code="KeyZ" label="⌘Z" /></dt><dd>撤回上一筆</dd></div>
        <div><dt><Keycap code="Space" /></dt><dd>放大（黑底；放大時也能分類）</dd></div>
        <div><dt><Keycap code="KeyB" /></dt><dd>書籤：下次從這張開始</dd></div>
        <div><dt><Keycap code="KeyF" /></dt><dd>全螢幕</dd></div>
        <div><dt><Keycap code="Tab" /></dt><dd>總覽：看全部縮圖、跳到某張</dd></div>
        <div><dt><Keycap code="Slash" /></dt><dd>打開這個說明</dd></div>
      </dl>
      <p className={styles.note}>照片留在本機，原檔不動，紀錄自動保存。</p>
    </Dialog>
  )
}
