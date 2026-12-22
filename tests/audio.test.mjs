import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'

test('lobby and match each ship separate local audio files for both clients', async () => {
  for (const folder of ['web/assets/music', 'miniprogram/assets']) {
    const [a, b] = await Promise.all(['lobby', 'match'].map(async name => {
      const file = await readFile(new URL('../' + folder + '/' + name + '.mp3', import.meta.url))
      assert.equal(file.toString('ascii', 0, 3), 'ID3')
      assert.ok(file.length > 200000)
      return file
    }))
    assert.notDeepEqual(a, b)
    if (folder.startsWith('miniprogram/')) assert.ok(a.length+b.length < 700000)
  }
})

test('gesture unlock, pending track changes, fading, volume and lifecycle', async t => {
  const memory = new Map()
  const sources = []
  const requests = []
  const pending = []
  const audio = {
    currentTime: 3,
    state: 'suspended',
    async suspend() { this.state = 'suspended' },
    async resume() { this.state = 'running' },
    decodeAudioData: label => new Promise(resolve => pending.push(() => resolve(label))),
    createBufferSource() {
      const source = {
        start() { sources.push(this) },
        stop(time) { this.stopAt = time },
        connect(node) { this.node = node; return node }
      }
      return source
    },
    createGain() {
      return {
        gain: {
          setValueAtTime(value) { this.value = value },
          setTargetAtTime(value) { this.value = value }
        },
        connect() {}
      }
    }
  }
  const browser = {
    document: new EventTarget(),
    window: Object.assign(new EventTarget(), { AudioContext: function () { return audio } }),
    location: new URL('https://example.test'),
    localStorage: { getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v) },
    async fetch(url) {
      requests.push(url.pathname)
      return {ok: true, arrayBuffer: () => url.pathname.split('/').pop()}
    }
  }
  for (const [key, value] of Object.entries(browser)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable:true })
    t.after(() => saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key])
  }
  const music = await import('../web/audio.js')
  assert.equal(music.musicEnabled, true)
  music.setScene('home')
  assert.equal(requests.length, 0)
  document.dispatchEvent(new Event('click'))
  document.dispatchEvent(new Event('click'))
  await tick()
  assert.equal(requests.length, 1)
  music.setScene('playing')
  music.setScene('playing')
  await tick()
  assert.equal(requests.length, 2)
  pending.pop()()
  pending.pop()()
  await tick()
  assert.deepEqual(sources.map(s=>s.buffer), ['match.mp3'])
  assert.ok(sources[0].loop)
  music.setMusicVolume(110)
  assert.equal(music.musicVolume, 100)
  assert.ok(Math.abs(sources[0].node.gain.value - .7) < .001)

  music.setScene('finished')
  await tick()
  pending.pop()()
  await tick()
  assert.equal(sources[1].buffer, 'lobby.mp3')
  assert.ok(sources[0].stopAt > audio.currentTime)
  assert.equal(sources[0].node.gain.value, 0)
  window.dispatchEvent(new Event('pagehide'))
  assert.equal(audio.state, 'suspended')
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(audio.state, 'running')
  assert.equal(requests.length, 3)

  music.toggleMusic()
  assert.equal(music.enabled, true)
  assert.equal(memory.get('tide.musicEnabled'), 'false')
  assert.equal(sources[1].node.gain.value, 0)
  music.toggleMusic()
  await tick()
  music.toggleMusic()
  pending.pop()()
  await tick()
  assert.equal(sources.length, 2)
})
