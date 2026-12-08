// 示範相冊：組員在紐西蘭拍的照片（縮小到 1280px）。照片檔放在 public/demo/。

export interface DemoAlbum {
  id: string
  label: string
  files: string[]
  /** 首頁卡片的封面照片；沒有就顯示純文字卡 */
  cover?: string
}

const jpg = (...names: string[]) => names.map((n) => `DSC0${n}.jpg`)

/** 首頁毛玻璃後面的封面 */
export const START_COVER = 'DSC03219.jpg'

export const DEMO_ALBUMS: DemoAlbum[] = [
  // 2496～2501 是 4 秒內的連拍，會自動合成一組
  { id: 'lake', label: '湖邊連拍', files: jpg('2495', '2496', '2497', '2498', '2499', '2500', '2501'), cover: 'DSC02497.jpg' },
  { id: 'queenstown', label: '皇后鎮', files: jpg('3475', '3603', '3667', '3683'), cover: 'DSC03475.jpg' },
  { id: 'fjord', label: '峽灣', files: jpg('1575', '1671', '1783', '2039'), cover: 'DSC01671.jpg' },
  { id: 'farm', label: '牧場', files: jpg('2704', '2720', '3219', '3283'), cover: 'DSC03283.jpg' },
  // RAW 檔不需要真的存在：scan() 只看副檔名就會把它們算進「不支援」
  { id: 'raw', label: '相機 RAW 備份', files: ['DSC00412.ARW', 'DSC00413.ARW', 'DSC00414.ARW', 'DSC00415.ARW'] },
]

/** public/demo/ 裡某個檔案的網址（網站放在 /photo-select/ 底下，所以要接 BASE_URL） */
export const demoUrl = (file: string) => `${import.meta.env.BASE_URL}demo/${file}`
