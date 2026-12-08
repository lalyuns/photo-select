let ctx: AudioContext | null = null

const NOTES = [880, 784, 659, 587, 523, 440, 392, 330, 294, 262]

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function beep(ac: AudioContext, freq: number, start: number, length: number, volume: number) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(ac.destination)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

export function playAssign(index: number, isDelete: boolean) {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  if (isDelete) {
    beep(ac, 330, t, 0.07, 0.12)
    beep(ac, 262, t + 0.075, 0.09, 0.12)
  } else beep(ac, NOTES[index % NOTES.length], t, 0.09, 0.12)
}

export function playUndo() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  beep(ac, 523, t, 0.05, 0.08)
  beep(ac, 392, t + 0.05, 0.07, 0.08)
}

export function playBatchDone() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  ;[523, 659, 784].forEach((f, i) => beep(ac, f, t + i * 0.08, 0.12, 0.1))
}
