// Optional WebGL smoke test. Use the same Chrome and Playwright install as tests/browser.cjs.
const { chromium } = require('playwright')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')
const { viewModel } = require('../pages/game/view')

async function run() {
  const { createGame, addPlayer, lobbyAction, snapshot } = await import('../../server/game.mjs')
  const game = createGame('111111')
  for (let i = 0; i<6; i++) {
    addPlayer(game, 'p'+i, { name:'玩家'+i, avatar:i }, i!==0)
  }
  lobbyAction(game, 'p0', {type:'start'}, Date.now())
  const room = viewModel(snapshot(game, 'p0', 1, Date.now()), 'p0')
  const chrome = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader'] })
  try {
    const page = await chrome.newPage({ viewport:{width:710,height:710}, deviceScaleFactor:1 })
    const wxss = readFileSync(resolve(__dirname,'../pages/game/index.wxss'),'utf8').replaceAll('rpx','px')
    await page.setContent('<style>body {margin:0;} view {display:block;} '+wxss+'</style><view class="harbour"><canvas id="stage" class="sea"></canvas></view>')
    const js = readFileSync(resolve(__dirname,'../pages/game/island.js'),'utf8')
    await page.addScriptTag({ content:'const module={exports:{}};\n'+js })
    await page.evaluate(room=>{
      const canvas = document.getElementById('stage')
      canvas.requestAnimationFrame = f=>window.requestAnimationFrame(f)
      canvas.cancelAnimationFrame = f=>window.cancelAnimationFrame(f)
      window.glScene=module.exports.createScene(canvas,900)
      window.board=room
    },room)
    for (let turn=0;turn<4;turn++) {
      const status = await page.evaluate(turn=>{
        const {board, glScene}=window
        if (turn===1) {
          const plans = ['yard','hotel','market']
          let j = 0
          board.players.forEach((p,i)=>p.pos=2+i*5)
          board.tiles = board.tiles.map(t=> {
            if (!t.price) return t
            return {
              ...t, level:1+t.id%3, color:board.players[t.id%6].color,
              building:t.large?plans[j++%3]:null
            }
          })
        }
        glScene.update(board,turn)
        glScene.pause()
        const holder = document.querySelector('.harbour')
        for (const label of holder.querySelectorAll('.lot')) label.remove()
        for (const tile of board.tiles) {
          const pos = module.exports.project(tile,turn)
          const label = document.createElement('view')
          label.className = 'lot'
          label.style.cssText = 'top:'+pos.y+'%;left:'+pos.x+'%'
          const text = document.createElement('span')
          text.className = 'tag' + (tile.large ? ' premium':'') + (tile.current ? ' here':'')
          text.textContent = tile.priceTag
          label.appendChild(text)
          holder.appendChild(label)
        }
        const canvas = document.getElementById('stage')
        const gl = canvas.getContext('webgl')
        const pixels = new Uint8Array(480*480*4)
        gl.readPixels(210,210,480,480,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const boxes = [...document.querySelectorAll('.tag')].map(t=>t.getBoundingClientRect())
        return {
          error:gl.getError(),
          colors:new Set(new Uint32Array(pixels.buffer)).size,
          inside: boxes.every(r=>r.left>=0 && r.top>=0 && r.bottom<=710 && r.right<=710)
        }
      },turn)
      assert.equal(status.error,0)
      assert.equal(status.inside,true)
      assert.ok(status.colors>50)
      if (process.argv[2]) await page.screenshot({path:resolve(process.argv[2],'wx-stage-'+turn+'.png')})
    }
    await page.evaluate(()=>window.glScene.destroy())
    console.log('微信小程序棋盘在 Chrome WebGL 中完成四个视角的渲染检查。')
  } finally {
    await chrome.close()
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
