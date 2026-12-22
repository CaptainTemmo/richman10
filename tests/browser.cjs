// Optional end-to-end check. Run `node tests/browser.cjs` with Playwright and Chrome available.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { chromium } = require('playwright')

const action = (page, type) => page.locator(`[data-act="${type}"]`)
const phase = (page, name) => page.locator(`body[data-phase="${name}"]`).waitFor()

async function profile(page, name, avatar) {
  await page.locator('#connection.connected').waitFor()
  await action(page, 'profile').click()
  await page.locator('input[name=name]').fill(name)
  await page.locator(`[data-act=pick][data-id="${avatar}"]`).click()
  await page.locator('[data-form=profile] .big').click()
  await page.locator('.profile strong', { hasText: name }).waitFor()
}

async function lobby(host, guest) {
  await Promise.all([profile(host, '海风', 0), profile(guest, '白沙', 2)])
  await action(host, 'create').click()
  await phase(host, 'lobby')
  const code = await host.locator('.seat-info strong').textContent()
  assert.match(code, /^\d{6}$/)
  await action(guest, 'join').click()
  await guest.locator('input[name=code]').fill(code)
  await guest.locator('[data-form=join] .big').click()
  await phase(guest, 'lobby')
  await host.locator('.seat strong', { hasText: '白沙' }).waitFor()
  assert.equal(await guest.locator('.seat-info strong').textContent(), code)
  await guest.locator('[data-act=team]:enabled').click()
  await guest.locator('[data-act=pickTeam]').last().click()
  await host.locator('.seat', { hasText: '白沙' }).locator('.team', { hasText: '6 队' }).waitFor()
  await host.locator('[data-act=rounds][data-id="10"]').click()
  await guest.locator('[data-act=rounds].selected[data-id="10"]').waitFor()
  const unlimited = '[data-act=rounds][data-id="0"]'
  assert.equal(await host.locator(unlimited).textContent(), '无限')
  assert.ok(await guest.locator(unlimited).isDisabled())
  await host.locator(unlimited).click()
  await guest.locator(unlimited + '.selected').waitFor()
  assert.match(await guest.locator('.rounds').textContent(), /最后一队获胜/)
  for (let n = 3; n <= 6; n++) {
    await action(host, 'addBot').first().click()
    await guest.locator('article.seat').nth(n - 1).waitFor()
  }
  assert.equal(new Set(await guest.locator('.team-select .team').allTextContents()).size, 6)
  assert.ok(await action(host, 'start').isDisabled())
  await action(guest, 'ready').click()
  await action(host, 'start').click()
  for (const page of [host, guest]) {
    await phase(page, 'playing')
    assert.equal(await page.locator('.match-bar > span').textContent(), '无限 · 第 1 轮')
    assert.equal(await action(page, 'tile').count(), 28)
    assert.equal(await action(page, 'player').count(), 6)
    assert.equal(await action(page, 'inspectCard').count(), 4)
    assert.ok((await page.locator('.room-code').textContent()).includes(code))
  }
  console.log('Desktop and mobile clients synchronized a six-team room.')
}

async function turn(active, observer, card) {
  const boosted = card === 'boost'
  await action(active, 'roll').waitFor()
  await observer.locator('.waiting').waitFor()
  await active.locator(`[data-act=inspectCard][data-id="${card}"]`).click()
  await action(active, 'card').click()
  const label = boosted ? '快艇卡' : '护航卡'
  await active.locator('.prompt', { hasText: label }).waitFor()
  await observer.locator('.prompt', { hasText: label }).waitFor()
  if (boosted) {
    await active.reload()
    await action(active, 'roll').waitFor()
    assert.equal(await action(active, 'roll').textContent(), '掷双骰')
    assert.equal(await action(active, 'inspectCard').count(), 3)
  }
  await action(active, 'roll').click()
  for (const page of [active, observer]) {
    await page.locator('.dice-set .die').first().waitFor({ state: 'attached' })
    assert.equal(await page.locator('.dice-set .die').count(), boosted ? 2 : 1)
    await page.locator('.match:not(.moving)').waitFor()
  }
  const dice = page => page.locator('.dice-set .die').evaluateAll(nodes => nodes.map(node => node.children.length))
  assert.deepEqual(await dice(active), await dice(observer))
  if (await action(active, 'buy').count()) {
    const owned = await observer.locator('.tile.built').count()
    await action(active, 'buy').click()
    const projects = active.locator('dialog[open] [data-act=project]')
    if (await projects.count()) await projects.first().click()
    // The follow camera may hide off-screen labels while it is panning.
    await observer.locator('.tile.built').nth(owned).waitFor({state:'attached'})
  }
  await action(active, 'end').click()
  await active.locator('.waiting').waitFor()
}

async function musicAndShipyard(page) {
  await page.locator('#connection.connected').waitFor()
  assert.equal(await page.evaluate(() => window.musicLoops.length), 0)
  await page.getByRole('button', {name:'设置', exact:true}).click()
  await page.waitForFunction(() => window.musicLoops.length === 1)
  const settings = page.locator('dialog[open]')
  const music = settings.locator('[data-act=music]')
  await music.click()
  assert.match(await music.textContent(), /关闭/)
  assert.match(await settings.locator('[data-act=sound]').textContent(), /开启/)
  await settings.locator('.volume input').fill('36')
  assert.equal(await settings.locator('output').textContent(), '36%')
  await music.click()
  await page.waitForFunction(() => window.musicLoops.length === 2)
  await settings.locator('[data-act=close]').first().click()
  await action(page, 'quick').click()
  await phase(page, 'playing')
  await page.waitForFunction(() => window.musicLoops.length === 3)
  const [lobby, restarted, match] = await page.evaluate(() => window.musicLoops)
  assert.ok(lobby > 0 && lobby === restarted && match > 0 && match !== lobby)
  assert.equal(await action(page, 'player').count(), 3)
  assert.match(await page.locator('.match-bar > span').textContent(), /第 1 .*10 轮/)
  if (await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))) {
    await page.locator('.world canvas').waitFor()
    assert.ok(await page.locator('.tile[hidden]').count() > 0)
    assert.equal(await page.locator('.tile[hidden]:visible').count(), 0)
    await page.locator('[data-camera=toggle]').click()
    await page.waitForFunction(() => document.querySelectorAll('.wide .tile:not([hidden])').length === 28)
    await page.locator('[data-camera=reset]').click()
    await page.locator('.tile[hidden]').first().waitFor({ state: 'attached' })
    assert.equal(await page.locator('.tile[hidden]:visible').count(), 0)
  }
  await page.locator('[data-act=inspectCard][data-id=pilot]').click()
  assert.ok(await action(page, 'card').isDisabled())
  const coral = action(page, 'pickTarget').filter({hasText:/4 点 · 珊瑚湾/})
  assert.match(await coral.textContent(), /大地产/)
  await coral.click()
  await action(page, 'card').click()
  await page.locator('.prompt', {hasText:/领航卡.*4 点/}).waitFor()
  await action(page, 'roll').click()
  await action(page, 'buy').waitFor()
  await page.locator('.match:not(.moving)').waitFor()
  assert.equal(await page.locator('.dice-set .die i').count(), 4)
  assert.match(await page.locator('.prompt').textContent(), /珊瑚湾.*大地产/)
  await action(page, 'buy').click()
  assert.equal(await action(page, 'project').count(), 3)
  await page.locator('[data-act=project][data-id="buy/yard"]').click()
  const property = page.locator('.tile.built.large[data-id="4"]')
  await property.waitFor({state:'attached'})
  await page.reload()
  await property.waitFor({state:'attached'})
  await action(page, 'settings').click()
  assert.equal(await settings.locator('.volume input').inputValue(), '36')
  await settings.locator('[data-act=close]').first().click()
  await property.click()
  assert.equal(await settings.locator('h2').textContent(), '珊瑚湾')
  assert.match(await settings.locator('.owner').first().textContent(), /大地产.*快艇船厂/)
  assert.match(await settings.locator('.prices .here').textContent(), /1 级租金/)
  console.log('Music switched scenes, pilot chose 4 and the shipyard survived a reload.')
}

async function playToResults(host, guest) {
  await action(host, 'create').click()
  await phase(host, 'lobby')
  const code = await host.locator('.seat-info strong').textContent()
  await host.locator('[data-act=rounds][data-id="10"]').click()
  await guest.goto(new URL('/?room=' + code, guest.url()).href)
  assert.equal(await guest.locator('[name=code]').inputValue(), code)
  await guest.locator('[data-form=join] .big').click()
  await action(guest, 'ready').click()
  await action(host, 'start').click()
  for (let i = 0; i < 20; i++) {
    const page = i % 2 === 0 ? host : guest
    await action(page, 'roll').click()
    await page.locator('[data-act=end],.podium').first().waitFor()
    if (await page.locator('.podium').count()) break
    if (i < 8 && await action(page, 'buy').count()) {
      await action(page, 'buy').click()
      const plans = page.locator('dialog[open] [data-act=project]')
      if (await plans.count()) await plans.first().click()
      await page.locator('.actions .big[data-act=end]').waitFor()
    }
    await action(page, 'end').click()
    await page.locator('.waiting,.podium').first().waitFor()
    if (await page.locator('.podium').count()) break
  }
  await Promise.all([host, guest].map(page => page.locator('.podium').waitFor()))
  assert.deepEqual(await host.locator('.score').allTextContents(), await guest.locator('.score').allTextContents())
  await action(host, 'rematch').click()
  await phase(guest, 'lobby')
  assert.equal(await action(guest, 'ready').textContent(), '准备')
  await guest.locator('[data-act=rounds].selected[data-id="10"]').waitFor()
  assert.equal(await host.locator('.seat-info strong').textContent(), code)
  console.log('Players reached the same results and returned to their room for a rematch.')
}

async function run() {
  const { createServer } = await import('../server/index.mjs')
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let browser
  try {
    const url = 'http://127.0.0.1:' + server.address().port
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const errors = []
    async function open(options) {
      const context = await browser.newContext({ reducedMotion: 'no-preference', ...options })
      const page = await context.newPage()
      page.setDefaultTimeout(9000)
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => {
        if (response.status() >= 400 && !response.url().endsWith('/api/state')) {
          errors.push(response.status() + ' ' + response.url())
        }
      })
      await page.addInitScript(() => {
        // Observe actual decoded loops while retaining native Web Audio playback.
        window.musicLoops = []
        const start = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function (...args) {
          const result = start.apply(this, args)
          if (this.loop) window.musicLoops.push(this.buffer.duration)
          return result
        }
      })
      await page.goto(url)
      return page
    }
    const solo = await open({viewport:{width:1366,height:850}})
    await musicAndShipyard(solo)
    await solo.context().close()
    const host = await open({ viewport: { width: 1366, height: 850 } })
    const guest = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await lobby(host, guest)
    await guest.reload()
    await guest.locator('.player strong', { hasText: '白沙（我）' }).waitFor()
    assert.equal(await guest.locator('.match-bar > span').textContent(), '无限 · 第 1 轮')
    await turn(host, guest, 'boost')
    await turn(guest, host, 'shield')
    console.log('Both clients reconnected, used cards and rolled matching dice.')
    await action(host, 'roll').waitFor({ timeout: 32000 })
    assert.equal(await host.locator('.match-bar > span').textContent(), '无限 · 第 2 轮')
    await action(guest, 'scores').click()
    assert.equal(await guest.locator('dialog .score').count(), 6)
    assert.match(await guest.locator('dialog p').textContent(), /还剩 6 支队伍/)
    assert.equal(await guest.locator('dialog .score small', {hasText:'在场 1 / 1'}).count(), 6)
    await action(guest, 'close').click()
    for (const page of [guest, host]) {
      // Make the outstanding long poll see the revoked token before leave returns.
      await page.route('**/api/action', async route => {
        const response = await route.fetch()
        await new Promise(resolve => setTimeout(resolve, 250))
        await route.fulfill({ response })
      })
      await action(page, 'leave').click()
      await action(page, 'confirmLeave').click()
      await phase(page, 'home')
      await page.locator('body:not([aria-busy])').waitFor()
      assert.equal(await page.locator('#toast.visible').count(), 0)
    }
    console.log('All four bots completed their turns and both players left successfully.')
    if (process.argv.includes('--full')) {
      await Promise.all([host.context().close(), guest.context().close()])
      await playToResults(
        await open({viewport:{width:1280,height:800}, reducedMotion:'reduce'}),
        await open({viewport:{width:375,height:667}, isMobile:true, hasTouch:true, reducedMotion:'reduce'})
      )
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    server.close()
    server.closeAllConnections()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
