import { read, write } from './client.js'

let audio, current, pending
let scene = 'lobby'
let pageHidden = false
export let enabled = read('sound', true)
export let musicEnabled = read('musicEnabled', true)
export let musicVolume = percent(read('musicVolume', 55))

function percent(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 55
}

function background() {
  return document.hidden || pageHidden
}

// Web Audio gain works on mobile even where HTMLMediaElement.volume is read-only.
// Keep one loop for the entire scene regardless of the number of board renders.
function fadeOut(seconds) {
  if (!current) return
  current.gain.setTargetAtTime(0, audio.currentTime, seconds/5)
  current.source.stop(audio.currentTime + seconds)
  current = null
}

async function syncMusic() {
  if (!audio) return
  const wanted = musicEnabled ? scene : null
  if (pending && pending.name !== wanted) {
    pending.abort()
    pending = null
  }
  if (!wanted) return fadeOut(.15)
  if (current?.name === wanted || pending || background()) return

  const request = new AbortController()
  pending = { name: wanted, abort: () => request.abort() }
  try {
    const url = new URL('./assets/music/' + wanted + '.mp3', import.meta.url)
    const response = await fetch(url, { signal: request.signal })
    if (!response.ok) return
    const buffer = await audio.decodeAudioData(await response.arrayBuffer())
    if (request.signal.aborted) return

    const source = audio.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const channel = audio.createGain()
    channel.gain.setValueAtTime(0, audio.currentTime)
    channel.gain.setTargetAtTime(musicVolume * .007, audio.currentTime, .25)
    source.connect(channel).connect(audio.destination)
    source.onended = () => { source.disconnect(); channel.disconnect() }
    source.start()
    fadeOut(.95)
    current = { name: wanted, source, gain: channel.gain }
  } catch {
    // A cancelled load, offline server or unsupported codec must not block a turn.
  } finally {
    if (!request.signal.aborted) pending = null
  }
}

export function setScene(phase) {
  const name = phase === 'playing' ? 'match' : 'lobby'
  if (name !== scene) {
    scene = name
    syncMusic()
  }
}

export function toggleMusic() {
  musicEnabled = !musicEnabled
  write('musicEnabled', musicEnabled)
  syncMusic()
}

export function setMusicVolume(value) {
  musicVolume = percent(value)
  write('musicVolume', musicVolume)
  current?.gain.setTargetAtTime(musicVolume * .007, audio.currentTime, .03)
}

function wake() {
  if (background()) return
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state !== 'running') audio.resume().catch(() => {})
    syncMusic()
  } catch { /* Web Audio is optional. */ }
}

function visibility() {
  if (!audio) return
  if (background()) audio.suspend().catch(() => {})
  else wake()
}

// Unlock synchronously on trusted gestures, even when effects are disabled.
for (const event of ['pointerdown', 'touchend', 'keydown', 'click']) {
  document.addEventListener(event, wake, { capture: true, passive: true })
}
document.addEventListener('visibilitychange', visibility)
window.addEventListener('pagehide', () => { pageHidden = true; visibility() })
window.addEventListener('pageshow', () => { pageHidden = false; visibility() })

const melodies = {
  tap: [640, 840], coin: [784, 988, 1318], step: [370],
  roll: [220, 330, 440, 554, 660], turn: [523, 784, 1046],
  win: [523, 659, 784, 1046, 784, 1046, 1318]
}
export function play(kind = 'tap') {
  if (!enabled || !audio || background()) return
  try {
    melodies[kind].forEach((freq, index) => {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      const time = audio.currentTime + index * (kind === 'tap' ? .045 : .082)
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(.001, time)
      gain.gain.exponentialRampToValueAtTime(.09, time + .008)
      gain.gain.exponentialRampToValueAtTime(.001, time + .18)
      osc.connect(gain).connect(audio.destination)
      osc.start(time)
      osc.stop(time + .21)
    })
  } catch { /* Gameplay can continue without audio. */ }
}
export function toggleSound() {
  enabled = !enabled
  write('sound', enabled)
  play()
}
