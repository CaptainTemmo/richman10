// No audio is started until the first user gesture. Each page owns its contexts.
const notes = {
  tap: [665,865], roll: [205,290,390,520,660], step: [380],
  coin: [784,988,1318], turn: [523,784,1046], win: [523,659,784,1046,784,1046,1318]
}
const key = 'tide:audio'

class Sound {
  constructor(api) {
    this.api = api
    this.settings = { music:true, effects:true, volume:36, ...api.getStorageSync(key) }
    this.visible = false
    this.activated = false
    this.track = 'lobby'
  }
  change(name, value) {
    this.settings = { ...this.settings, [name]: value }
    this.api.setStorageSync(key, this.settings)
    this.sync()
    return this.settings
  }
  begin() {
    if (this.activated) return
    this.activated = true
    this.sync()
  }
  scene(phase) {
    this.track = phase === 'playing' ? 'match' : 'lobby'
    this.sync()
  }
  show(visible) {
    this.visible = visible
    this.sync()
  }
  sync() {
    if (!this.activated) return
    try {
      if (!this.visible || !this.settings.music || !this.settings.volume) {
        if (this.bg) this.bg.pause()
        this.playing = false
        return
      }
      if (!this.bg) {
        this.bg = this.api.createInnerAudioContext()
        this.bg.loop = true
        this.bg.onError(() => {
          this.playing = false
          this.api.showToast({ title:'背景音乐暂不可用', icon:'none' })
        })
      }
      this.bg.volume = this.settings.volume / 100
      if (this.loaded !== this.track) {
        if (this.loaded) this.bg.stop()
        this.loaded = this.track
        this.bg.src = '/assets/' + this.track + '.mp3'
        this.playing = false
      }
      if (!this.playing) {
        this.bg.play()
        this.playing = true
      }
    } catch { /* Audio context may not be available on older devices. */ }
  }
  play(kind) {
    if (!this.activated || !this.visible || !this.settings.effects || !this.api.createWebAudioContext) return
    try {
      if (!this.fx) this.fx = this.api.createWebAudioContext()
      const fx = this.fx
      notes[kind].forEach((frequency, i) => {
        const source = fx.createOscillator()
        const gain = fx.createGain()
        const start = fx.currentTime + i*(kind==='tap' ? 0.042 : 0.078)
        source.frequency.value = frequency
        gain.gain.setValueAtTime(0.001,start)
        gain.gain.linearRampToValueAtTime(0.08,start+0.01)
        gain.gain.exponentialRampToValueAtTime(0.001,start+0.16)
        source.connect(gain)
        gain.connect(fx.destination)
        source.start(start)
        source.stop(start+0.165)
      })
    } catch { /* Keep the room playable even when Web Audio is disabled. */ }
  }
  destroy() {
    if (this.bg) this.bg.destroy()
    if (this.fx && this.fx.close) this.fx.close()
    this.bg = this.fx = null
  }
}
module.exports = Sound
