export interface DemoAlbum {
  id: string
  label: string
  files: string[]
  cover: string
}

const jpg = (...names: string[]) => names.map((n) => `DSC0${n}.jpg`)

export const START_COVER = 'DSC03219.jpg'

export const DEMO_ALBUMS: DemoAlbum[] = [
  { id: 'lake', label: '湖邊連拍', files: jpg('2495', '2496', '2497', '2498', '2499', '2500', '2501'), cover: 'DSC02497.jpg' },
  { id: 'queenstown', label: '皇后鎮', files: jpg('3475', '3603', '3667', '3683'), cover: 'DSC03475.jpg' },
  { id: 'fjord', label: '峽灣', files: jpg('1575', '1671', '1783', '2039'), cover: 'DSC01671.jpg' },
  { id: 'farm', label: '牧場', files: jpg('2704', '2720', '3219', '3283'), cover: 'DSC03283.jpg' },
]

export const demoUrl = (file: string) => `${import.meta.env.BASE_URL}demo/${file}`
