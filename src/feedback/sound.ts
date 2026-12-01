// 分類提示音（計畫一）：用 Web Audio 現場合成，不用放音檔。
// 每個分類一個音高（第 1 類最高），「刪除」用比較低的兩聲，聽聲音就知道按到哪一類。
let ctx: AudioContext | null = null

/** 大調五聲音階，排在一起都好聽 */
const NOTES = [880, 784, 659, 587, 523, 440, 392, 330, 294, 262]

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null // 瀏覽器不支援就安靜
  }
}

function beep(ac: AudioContext, freq: number, start: number, length: number, volume: number) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  // 快速淡入淡出，避免「啪」一聲
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(ac.destination)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

/** 分類音：index = 分類在清單裡的位置 */
export function playAssign(index: number, isDelete: boolean) {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  if (isDelete) {
    beep(ac, 330, t, 0.07, 0.12)
    beep(ac, 262, t + 0.075, 0.09, 0.12)
  } else beep(ac, NOTES[index % NOTES.length], t, 0.09, 0.12)
}

/** 撤回音：往下滑的短音 */
export function playUndo() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  beep(ac, 523, t, 0.05, 0.08)
  beep(ac, 392, t + 0.05, 0.07, 0.08)
}

/** 一批完成：上行三音 */
export function playBatchDone() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  ;[523, 659, 784].forEach((f, i) => beep(ac, f, t + i * 0.08, 0.12, 0.1))
}
