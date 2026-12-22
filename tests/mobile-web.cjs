// Exercises the generated app web bundles in Chrome. This does not boot a native runtime.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { resolve } = require('node:path')

async function run() {
  const {createServer} = await import('../server/index.mjs')
  const roots = ['android/app/src/main/assets/public','ios/App/App/public']
  const servers = roots.map(root => createServer({webRoot: resolve('platforms',root)}))
  const shutdown = new AbortController()
  let browser
  try {
    for (const server of servers) {
      server.listen(0,'127.0.0.1')
      await once(server,'listening')
    }
    const url = server => 'http://127.0.0.1:' + server.address().port
    browser = await chromium.launch({channel:'chrome',headless:true})
    const pages = []
    for (const [i,server] of servers.entries()) {
      const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
      page.setDefaultTimeout(6000)
      pages.push(page)
      // Intercept only the fake HTTPS host, routing both clients to the same local room server.
      await page.route('https://room.example.test/api/**', async route=>{
        const req = route.request()
        try {
          const response = await fetch(url(servers[0])+new URL(req.url()).pathname,{
            method:req.method(),body:req.postData(),headers:{'Content-Type':'application/json'},
            signal:shutdown.signal
          })
          await route.fulfill({status:response.status,headers:{'Access-Control-Allow-Origin':'*'},json:await response.json()})
        } catch (error) {
          if (!shutdown.signal.aborted) throw error
        }
      })
      await page.goto(url(server))
      assert.equal(await page.evaluate(()=>window.TIDE_PLATFORM), i===0?'android':'ios')
      const serverField=page.locator('[name=server]')
      await serverField.fill('http://room.example.test')
      await page.locator('form[data-form=settings] .big').click()
      await page.locator('dialog .error',{hasText:'HTTPS'}).waitFor()
      await serverField.fill('https://room.example.test')
      await page.locator('form[data-form=settings] .big').click()
      await page.locator('#connection.connected').waitFor()
    }
    const [a,b]=pages
    await a.locator('[data-act=create]').click()
    const code=await a.locator('.seat-info strong').textContent()
    await b.locator('[data-act=join]').click()
    await b.locator('input[name=code]').fill(code)
    await b.locator('[data-form=join] .big').click()
    const unlimited = '[data-act=rounds][data-id="0"]'
    await a.locator(unlimited).click()
    await b.locator(unlimited + '.selected').waitFor()
    assert.ok(await b.locator(unlimited).isDisabled())
    await b.locator('[data-act=ready]').click()
    await a.locator('[data-act=start]').click()
    await a.locator('[data-act=roll]').waitFor()
    await b.locator('.waiting').waitFor()
    await b.reload()
    await b.locator('.waiting').waitFor()
    assert.equal(await b.locator('.player').count(),2)
    for (const page of pages) {
      assert.equal(await page.locator('.match-bar > span').textContent(), '无限 · 第 1 轮')
    }
    console.log('Both mobile web bundles joined an unlimited game and retained its mode on reload.')
  } finally {
    shutdown.abort()
    await browser?.close()
    for(const server of servers) {
      server.close()
      server.closeAllConnections()
    }
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
