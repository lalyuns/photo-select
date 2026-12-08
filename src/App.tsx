import type { ComponentType } from 'react'
import { useAutoSave } from './hooks/useAutoSave'
import { useBrowserHistory } from './hooks/useBrowserHistory'
import { useBurstGroups } from './hooks/useBurstGroups'
import { useAppStore } from './store/useAppStore'
import type { Screen } from './types/model'
import { DoneScreen } from './screens/DoneScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { SetupScreen } from './screens/SetupScreen'
import { SortScreen } from './screens/SortScreen'
import { StartScreen } from './screens/StartScreen'

const SCREENS: Record<Screen, ComponentType> = {
  start: StartScreen,
  setup: SetupScreen,
  sort: SortScreen,
  review: ReviewScreen,
  done: DoneScreen,
}

export default function App() {
  const screen = useAppStore((s) => s.screen)
  useAutoSave()
  useBurstGroups()
  useBrowserHistory()
  const Current = SCREENS[screen]
  return <Current />
}
