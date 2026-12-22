import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { createServer } from '../../server/index.mjs'
import { createGame, addPlayer, lobbyAction, turnAction, snapshot } from '../../server/game.mjs'
import { refreshRents } from '../../server/estates.mjs'

const file = path => new URL('../' + path, import.meta.url)
const read = path => readFileSync(file(path), 'utf8')
const require = createRequire(file('pages/game/index.js'))
const { position, tokens, avatars } = require('./view')
const Sound = require('./sound')
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } })

async function until(predicate, label) {
  const deadline = Date.now() + 5000
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail('超时：' + label)
    await sleep(10)
  }
}

// 每个实例有独立的 Page、wx 存储和网络生命周期。所有状态都来自真实 HTTP 接口。
function device(server, storage = new Map(), query = {}) {
  let page
  const wx = {
    setStorageSync(key, value) { storage.set(key, structuredClone(value)) },
    getStorageSync(key) { return storage.get(key) || '' },
    removeStorageSync(key) { storage.delete(key) },
    pageScrollTo() {},
    showToast({ title }) { page.message = title },
    showModal({ success }) { success({ confirm: true }) },
    request({ url, method, header, data, success, fail }) {
      const controller = new AbortController()
      const request = fetch(url, {
        method, headers: header, body: JSON.stringify(data), signal: controller.signal
      }).then(async res => ({ statusCode: res.status, data: await res.json() }))
      request.then(success, fail)
      return { abort() { controller.abort() } }
    }
  }
  runInNewContext(read('pages/game/index.js'), {
    wx, setTimeout, setInterval, clearTimeout, clearInterval, require,
    Page(definition) { page = definition },
    getApp() { return { globalData: { server } } }
  })
  page.setData = (patch, callback) => {
    Object.assign(page.data, patch)
    callback?.()
  }
  page.storage = storage
  page.onLoad(query)
  page.onShow()
  return page
}

async function setup(t) {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const pages = []
  t.after(() => {
    pages.forEach(page => page.onUnload())
    server.closeAllConnections()
    server.close()
  })
  return (storage, query) => {
    const page = device(url, storage, query)
    pages.push(page)
    return page
  }
}

async function trigger(page, method, params = {}, value) {
  page.message = ''
  page[method](event(params, value))
  await until(() => !page.data.busy, method)
  assert.equal(page.message, '', method)
}
const act = (page, type, params) => trigger(page, 'action', { type, turn: page.data.room.turn, ...params })

test('资源、配置、WXML 元素和事件绑定', t => {
  for (const path of ['app.json', 'project.config.json', 'sitemap.json']) JSON.parse(read(path))
  for (const asset of [...avatars.map(a => a.image), 'assets/portrait.webp', 'assets/logo.webp', 'assets/island.webp',
    'assets/items.webp','assets/lobby.mp3','assets/match.mp3']) {
    assert.ok(readFileSync(file(asset)).length > 1024)
  }
  const page = device('https://example.invalid')
  t.after(() => page.onUnload())
  const wxml = read('pages/game/index.wxml').replace(/{{[\s\S]*?}}/g, '')
  for (const [, handler] of wxml.matchAll(/(?:bind|catch)\w+="(\w+)"/g)) {
    assert.equal(typeof page[handler], 'function', handler)
  }
  const stack = []
  for (const [, end, name, attrs] of wxml.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)) {
    if (end) assert.equal(stack.pop(), name)
    else if (!attrs.endsWith('/')) stack.push(name)
  }
  assert.equal(stack.length, 0)
})

test('环岛路线和同一地块六人定位', () => {
  assert.deepEqual([0, 7, 14, 21].map(position), [[0, 7], [0, 0], [7, 0], [7, 7]])
  const players = avatars.map(({ index }) => ({ id: index, avatar: index, team: index + 1 }))
  for (let i = 0; i < 28; i++) {
    const [x, y] = position(i)
    const [a, b] = position((i + 1) % 28)
    assert.equal(Math.abs(x - a) + Math.abs(y - b), 1)
    const pieces = tokens(players.map(p => ({ ...p, pos: i })))
    assert.equal(new Set(pieces.map(p => [p.top, p.left].join('/'))).size, 6)
    for (const p of pieces) {
      assert.ok(p.left >= 12.5 * x && p.top >= 12.5 * y)
      assert.ok(p.left + p.size <= 12.5 * (x + 1) && p.top + p.size <= 12.5 * (y + 1))
    }
  }
})

test('组队、分享、六队满员、用卡、断线续玩和离开', async t => {
  const launch = await setup(t)
  const host = launch()
  await trigger(host, 'enter')
  const { code } = host.data.room
  assert.equal(host.onShareAppMessage().path, '/pages/game/index?code=' + code)
  const guest = launch(undefined, { code, server: 'https://example.invalid' })
  assert.equal(guest.data.server, host.data.server)
  assert.equal(guest.data.joining, true)
  await trigger(guest, 'enter')
  assert.notEqual(guest.data.room.self.avatar, host.data.room.self.avatar)
  await trigger(guest, 'chooseAvatar', { index: 5 })
  await trigger(guest, 'pickTeam', { id: guest.data.room.self.id }, '0')
  await until(() => host.data.room.players[1]?.team === 1, '同队')
  assert.match(host.data.room.waiting, /两支/)
  await trigger(host, 'pickTeam', { id: guest.data.room.self.id }, '1')
  await trigger(host, 'rounds', { value: 10 })
  await act(host, 'addBot')
  await trigger(host, 'kick', host.data.room.players[2])
  for (let n = 0; n < 4; n++) await act(host, 'addBot')
  await trigger(guest, 'ready')
  await until(() => !host.data.room.waiting, '准备')
  assert.equal(new Set(host.data.room.players.map(p => p.team)).size, 6)
  await act(host, 'start')
  await act(host, 'card', { card: 'boost' })
  await act(host, 'roll')
  assert.equal(host.data.room.diceFaces.length, 2)
  assert.ok(host.data.moving)
  await until(() => !host.data.moving, '移动结束')
  const { self } = host.data.room
  host.onUnload()
  const next = launch(host.storage)
  assert.equal(next.data.savedCode, code)
  await trigger(next, 'resume')
  assert.equal(next.data.room.self.id, self.id)
  assert.equal(next.data.room.self.pos, self.pos)
  assert.ok(!JSON.stringify(next.data).includes(next._session.token))
  await act(next, 'end')
  await until(() => guest.data.room.self.active, '回合交接')
  await trigger(next, 'leave')
  await until(() => guest.data.room.host, '房主转交')
  assert.equal(guest.data.room.players.filter(p => p.bot).length, 5)
  await trigger(guest, 'leave')
  assert.equal(guest.data.room, null)
})

test('双人十轮比赛、资产结算、重开和移除玩家', async t => {
  const launch = await setup(t)
  const host = launch()
  await trigger(host, 'enter')
  const guest = launch(undefined, { code: host.data.room.code })
  await trigger(guest, 'enter')
  await trigger(guest, 'ready')
  await trigger(host, 'rounds', { value: 10 })
  await act(host, 'start')
  for (let i = 0; i < 20; i++) {
    const page = i % 2 ? guest : host
    await until(() => page.data.room.phase === 'finished' || page.data.room.turn === i + 1, '回合更新')
    if (page.data.room.phase === 'finished') break
    assert.ok(page.data.room.self.active)
    await act(page, 'roll')
    const room = page.data.room
    if (room.phase === 'finished') break
    if (['buy', 'upgrade'].includes(room.step)) await act(page, room.step)
    await act(page, 'end')
  }
  await until(() => [host, guest].every(p => p.data.room.phase === 'finished'), '结算')
  assert.ok(guest.data.room.winners.length)
  assert.equal(guest.data.room.scores.length, 2)
  await act(host, 'rematch')
  assert.equal(host.data.room.phase, 'lobby')
  assert.ok(host.data.room.waiting)
  await trigger(host, 'kick', host.data.room.players[1])
  await until(() => !guest.data.room, '移除后的凭据失效')
  assert.equal(guest.data.savedCode, '')
})

test('房主切换无限与限轮，访客同步，刷新后保留无限模式', async t => {
  const launch = await setup(t)
  const host = launch()
  await trigger(host, 'enter')
  assert.deepEqual([...host.data.roundOptions], [10, 20, 30, 0])
  assert.equal(host.data.room.roundLimit, '20 轮')
  const guest = launch(undefined, { code: host.data.room.code })
  await trigger(guest, 'enter')
  for (const n of [0, 30, 0]) {
    await trigger(host, 'rounds', { value: String(n) })
    await until(() => guest.data.room.maxRounds === n, '双方轮数同步')
    assert.equal(guest.data.room.roundLimit, n ? '30 轮' : '无限')
  }
  await trigger(guest, 'ready')
  await act(host, 'start')
  await until(() => guest.data.room.phase === 'playing', '无限开局')
  assert.equal(guest.data.room.roundTitle, '第 1 轮 · 无限')
  guest.onUnload()
  const resumed = launch(guest.storage)
  await trigger(resumed, 'resume')
  assert.equal(resumed.data.room.unlimited, true)
  assert.equal(resumed.data.room.teamsInPlay, 2)
  assert.equal(resumed.data.room.roundTitle, host.data.room.roundTitle)
})

test('无限模式超过 30 轮仍继续，队伍全员破产才淘汰', t => {
  const page = device('https://example.invalid')
  t.after(() => page.onUnload())
  const game = createGame('666666')
  for (let i = 1; i <= 3; i++) addPlayer(game, 'p' + i, { name: '队员'+i, avatar: i }, i !== 1)
  lobbyAction(game, 'p1', { type:'rounds', maxRounds:0 }, Date.now())
  lobbyAction(game, 'p1', { type:'team', playerId:'p2', team:1 }, Date.now())
  lobbyAction(game, 'p1', { type:'start' }, Date.now())
  const rivalTeam = game.players[2].team
  game.round = 30
  game.activeId = 'p3'
  game.step = 'end'
  game.players[0].money = game.players[1].money = 1
  Object.assign(game.board[1], { ownerId:'p3', level:1 })
  refreshRents(game)
  let version = 0
  page._session = { code:game.code, token:'fixture' }
  function perform(type) {
    turnAction(game, game.activeId, {type, turn:game.turn}, Date.now(), () => 0)
    page.receive({state:snapshot(game,'p1',++version,Date.now()),me:'p1'})
    return page.data.room
  }
  assert.equal(perform('end').roundTitle, '第 31 轮 · 无限')
  const afterFirst = perform('roll')
  assert.equal(afterFirst.phase, 'playing')
  assert.equal(afterFirst.teamsInPlay, 2)
  assert.equal(afterFirst.scores.find(s => s.team === 1).remaining, 1)
  perform('end')
  const afterSecond = perform('roll')
  assert.equal(afterSecond.phase,'finished')
  assert.equal(afterSecond.teamsInPlay,1)
  assert.equal(afterSecond.scores.find(s => s.team === 1).remaining, 0)
  assert.equal(afterSecond.winners, '第 ' + rivalTeam + ' 队')
})

test('切换服务器隔离凭据，离线暂退后可恢复，过期状态不回滚', async t => {
  const launch = await setup(t)
  const page = launch()
  await trigger(page, 'enter')
  const original = page.data.server
  const { code } = page.data.room
  const previous = await fetch(original + '/api/state', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(page._session)
  }).then(res => res.json())
  await act(page, 'addBot')
  page.receive(previous)
  assert.equal(page.data.room.players.length, 2)
  page.setData({ offline: true })
  await trigger(page, 'leave')
  assert.equal(page.data.room, null)
  assert.equal(page.data.savedCode, code)
  page.editServer(event({}, 'https://example.invalid/'))
  page.saveServer()
  assert.equal(page.data.server, 'https://example.invalid')
  assert.equal(page.data.savedCode, '')
  page.editServer(event({}, ''))
  page.saveServer()
  assert.equal(page.data.server, original)
  assert.equal(page.data.savedCode, code)
  await trigger(page, 'resume')
  assert.equal(page.data.room.players.length, 2)
  page.onHide()
  assert.equal(page._request, null)
  page.onShow()
  await trigger(page, 'leave')
  assert.equal(page.data.savedCode, '')
})

test('音乐需首次触摸，自动换曲，后台暂停与偏好恢复', () => {
  const calls = []
  let storage
  const ctx = {
    play() { calls.push(['play',this.src]) },
    pause() { calls.push(['pause']) },
    stop() { calls.push(['stop']) },
    destroy() { calls.push(['destroy']) },
    onError() {}
  }
  const api = {
    createInnerAudioContext: () => ctx,
    getStorageSync: () => storage,
    setStorageSync(key, value) { storage = structuredClone(value) }
  }
  const sound = new Sound(api)
  sound.show(true)
  assert.equal(calls.length, 0)
  sound.begin()
  sound.begin()
  assert.equal(calls.length, 1)
  assert.equal(ctx.loop, true)
  assert.equal(ctx.src,'/assets/lobby.mp3')
  sound.scene('playing')
  assert.equal(ctx.src,'/assets/match.mp3')
  sound.change('volume', 20)
  assert.equal(ctx.volume, 0.2)
  sound.show(false)
  assert.equal(calls.at(-1)[0],'pause')
  sound.show(true)
  assert.deepEqual(calls.at(-1),['play','/assets/match.mp3'])
  sound.change('music',false)
  sound.scene('finished')
  assert.equal(calls.at(-1)[0],'pause')
  assert.deepEqual(new Sound(api).settings, { music:false, volume:20, effects:true })
  sound.destroy()
  assert.equal(calls.at(-1)[0],'destroy')
})

test('选骰点抵达大地产，选择集市建造并向其他客户端同步', async t => {
  const launch = await setup(t)
  const a = launch()
  await trigger(a,'enter')
  const b = launch(undefined,{code:a.data.room.code})
  await trigger(b,'enter')
  await trigger(b,'ready')
  await act(a,'start')
  const room = a.data.room
  assert.equal(room.catalog.length,14)
  assert.equal(room.tiles.filter(t=>t.large).length,4)
  assert.equal(room.tiles.filter(t=>t.size==='small').length,16)
  const index = room.hand.findIndex(c=>c.card==='pilot')
  a.openSheet(event({sheet:'hand', index}))
  a.chooseTarget(event({index:3}))
  await act(a,'card',{card:'pilot'})
  await act(a,'roll')
  assert.equal(a.data.room.spot.id,4)
  assert.equal(a.data.room.spot.plans.length,3)
  assert.equal(a.data.room.step,'buy')
  await until(()=>!a.data.moving,'抵达珊瑚湾')
  a.openSheet(event({sheet:'plans'}))
  await act(a,'buy',{building:'market'})
  await until(()=>b.data.room.tiles[4].building==='滨海集市','同步集市')
  assert.equal(a.data.room.spot.plans.find(p=>p.chosen).id,'market')
  assert.equal(a.data.room.self.money,8800)
  assert.equal(a.data.room.canRebuild,false)
  await act(a,'end')
  await until(()=>b.data.room.self.active,'第二位玩家行动')
  b.openSheet(event({sheet:'hand',index:3}))
  b.chooseTarget(event({index:0}))
  await act(b,'card',{card:'barrier'})
  assert.equal(b.data.room.tiles[1].barrierTeam,2)
  for (let i=0;i<4;i++) {
    b.rotate()
    assert.equal(b.data.labels.length,28)
    assert.ok(b.data.labels.every(p=>p.x>=4 && p.x<=96 && p.y>=4 && p.y<=96))
  }
  assert.equal(b.data.angle,0)
})

test('交易面板的改建、购卡和玩家目标保留正确参数类型', async t => {
  const page = device('https://example.invalid')
  t.after(()=>page.onUnload())
  const game=createGame('555555')
  addPlayer(game,'p1',{name:'帆帆',avatar:0})
  addPlayer(game,'p2',{name:'舟舟',avatar:1},true)
  lobbyAction(game,'p1',{type:'start'},Date.now())
  let version=0
  page._session={ code:game.code, token:'mock' }
  const sync=()=> page.receive({state:snapshot(game,'p1',++version,Date.now()),me:'p1'})
  page.send=(route,body)=>{
    assert.equal(route,'action')
    turnAction(game,'p1',body,Date.now())
    sync()
  }
  Object.assign(game.board[4],{level:3,ownerId:'p1',building:'hotel'})
  refreshRents(game)
  game.step='end'
  game.players[0].pos=4
  sync()
  assert.ok(page.data.room.canRebuild)
  page.openSheet(event({sheet:'rebuild'}))
  await act(page,'rebuild',{building:'yard'})
  assert.equal(page.data.room.spot.building,'快艇船厂')
  assert.equal(page.data.room.spot.level,3)
  game.players[0].pos=7
  game.settled=false
  sync()
  assert.ok(page.data.room.shopOpen)
  await act(page,'shop',{card:'anchor'})
  assert.ok(!page.data.room.shopOpen)
  assert.equal(page.data.room.hand.at(-1).card,'anchor')
  game.step='roll'
  sync()
  page.openSheet(event({sheet:'hand',index:4}))
  page.chooseTarget(event({index:0}))
  await act(page,'card',{card:'anchor'})
  assert.equal(game.playedTarget,'p2')
  assert.ok(page.data.room.players[1].anchored)
})
