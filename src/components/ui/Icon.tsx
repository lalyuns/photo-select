// 小圖示：用 currentColor，跟著文字顏色變。
type IconName = 'folder' | 'lock' | 'back' | 'undo' | 'sliders' | 'sound' | 'mute' | 'stack' | 'bookmark' | 'bookmarkOn' | 'expand' | 'shrink' | 'grid'

interface Props {
  name: IconName
  size?: number
}

const PATHS: Record<IconName, string> = {
  folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  lock: 'M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  back: 'M14.5 6l-6 6 6 6',
  undo: 'M9 7L5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2',
  sliders: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4',
  sound: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5',
  bookmark: 'M7 4.5h10a.5.5 0 0 1 .5.5v15l-5.5-3.8L6.5 20V5a.5.5 0 0 1 .5-.5z',
  bookmarkOn: 'M7 4.5h10a.5.5 0 0 1 .5.5v15l-5.5-3.8L6.5 20V5a.5.5 0 0 1 .5-.5z', // 實心
  grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  expand: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15',
  shrink: 'M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5',
  stack: 'M7 4.5h12a1 1 0 0 1 1 1v10M4.5 8.5h11a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z',
}

export function Icon({ name, size = 17 }: Props) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'bookmarkOn' ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
