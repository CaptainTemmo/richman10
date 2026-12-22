// Optional test with the same Chrome and Playwright setup as tests/browser.cjs.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { chromium } = require('playwright')

async function run() {
  const { createServer } = await import('../../server/index.mjs')
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage()
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/index.html', route => route.fulfill({
      contentType: 'text/html',
      body: '<button>播放</button><script type="module">import * as sound from "./audio.js";window.sound=sound</script>'
    }))
    await page.addInitScript(() => {
      window.loops = []
      const createSource = AudioContext.prototype.createBufferSource
      AudioContext.prototype.createBufferSource = function () {
        const src = createSource.call(this)
        window.ctx = this
        window.loops.push(src)
        return src
      }
    })
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html')
    assert.equal(await page.evaluate(() => loops.length), 0)
    await page.locator('button').click()
    await page.waitForFunction(() => loops[0]?.loop && ctx.state === 'running')
    await page.evaluate(() => {
      sound.setScene('lobby')
      sound.setScene('playing')
      sound.setScene('playing')
    })
    await page.waitForFunction(() => loops[1]?.loop)
    const results = await page.evaluate(() => loops.map(({buffer}) => {
      const x = buffer.getChannelData(0)
      const rms = Math.sqrt(x.reduce((sum, value) => sum + value*value, 0)/x.length)
      return { channels: buffer.numberOfChannels, duration: buffer.duration, rms }
    }))
    assert.equal(results.length, 2)
    results.forEach(({channels, duration, rms}, i) => {
      assert.equal(channels, 2)
      assert.ok(Math.abs(duration - [57.6, 68.267][i]) < .01)
      assert.ok(rms>.08 && rms<.24)
    })
    console.log('Decoded Web Audio buffers', results)
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await page.waitForFunction(() => ctx.state === 'suspended')
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
    await page.waitForFunction(() => ctx.state === 'running')
    await page.evaluate(() => { sound.toggleMusic(); sound.setMusicVolume(35) })
    await page.reload()
    assert.deepEqual(await page.evaluate(() => [sound.musicEnabled, sound.musicVolume]), [false, 35])
    await page.locator('button').click()
    await page.evaluate(() => { sound.toggleSound(); sound.toggleMusic() })
    await page.waitForFunction(() => loops.length===1 && loops[0].loop && !sound.enabled)
    assert.deepEqual(errors, [])
    console.log('Music unlocked, changed scene, suspended, resumed and restored settings.')
  } finally {
    await browser?.close()
    server.close()
    server.closeAllConnections()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
