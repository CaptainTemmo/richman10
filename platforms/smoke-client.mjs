// Runs in the hidden, isolated renderer used by smoke.mjs. Exercise the same
// controls as a player, including native startup and real server requests.
export async function testClient() {
  const query = selector => document.querySelector(selector)
  const count = selector => document.querySelectorAll(selector).length
  const wait = async (select, label) => {
    const until = performance.now() + 18000
    do {
      const item = select()
      if (item && !document.body.hasAttribute('aria-busy')) return item
      await new Promise(resolve => setTimeout(resolve, 55))
    } while (performance.now() < until)
    throw Error('未能验证 ' + label + ' ' + (query('dialog .error, #toast.visible')?.textContent || ''))
  }
  const click = async selector => (await wait(() => query(selector + ':enabled'), selector)).click()
  if (window.TIDE_PLATFORM !== 'windows') throw Error('桌面运行环境未初始化')
  await wait(() => query('#connection.connected'), '内置服务器')
  await click('[data-act=profile]')
  if (count('[data-act=pick]') !== 6) throw Error('角色数量不符')
  await click('[data-act=pick][data-id="1"]')
  await click('[data-form=profile] .big')
  await wait(() => query('.profile img[src$="avatar-1.png"]'), '切换橘猫')
  await click('[data-act=create]')
  await click('[data-act=rounds][data-id="0"]')
  await click('[data-act=addBot]')
  await click('[data-act=start]')
  await wait(() => query('.match .board'), '游戏棋盘')
  await wait(() => query('.match-bar > span')?.textContent.includes('无限'), '无限模式轮数提示')
  const webgl = !!query('.match.world .board canvas')?.getContext('webgl2')
  if (!webgl && document.createElement('canvas').getContext('webgl2')) {
    throw Error('环境支持 WebGL 2，但三维棋盘未成功渲染')
  }
  if (webgl) {
    const gl = query('.board canvas').getContext('webgl2')
    if (!gl.drawingBufferWidth || !gl.drawingBufferHeight || gl.isContextLost()) throw Error('三维画面无效')
    await click('[data-camera=toggle]')
    await wait(() => query('.board.wide'), '全景视角')
    await click('[data-camera=reset]')
  } else if (count('.tile:not([hidden])') !== 28) {
    throw Error('平面棋盘地块数量不符')
  }
  if (count('.player') !== 2 || count('.card') !== 4 || count('.tile.small') !== 16 || count('.tile.large') !== 4) {
    throw Error('参赛人数、手牌或大小地产不符合新规则')
  }
  if ([...document.querySelectorAll('.player img, .card img')].some(img => img.complete && !img.naturalWidth)) {
    throw Error('头像或道具图未载入')
  }
  await click('[data-act=inspectCard][data-id=pilot]')
  await click('[data-act=pickTarget][data-id="3"]')
  await click('[data-act=card]')
  await wait(() => count('.card') === 3 && query('.prompt')?.textContent.includes('4'), '领航卡指定 4 点')
  await click('[data-act=roll]')
  await wait(() => query('.match:not(.moving) [data-act=buy]'), '掷骰移动')
  await click('[data-act=buy]')
  if (count('[data-act=project]') !== 3) throw Error('大地产方案未加载')
  await click('[data-act=project][data-id="buy/market"]')
  await wait(() => query('.tile.large.built[data-id="4"]'), '建造集市')
  const session = JSON.parse(localStorage.getItem('tide.session.' + location.origin))
  const res = await fetch('/api/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(session),
  })
  const { state } = await res.json()
  if (state.maxRounds !== 0) throw Error('服务端未保留房主选择的无限模式')
  if (Object.keys(state.catalog).length !== 14 || state.players[0].avatar !== 1 ||
      state.players[0].money !== 8800 || state.board[4].building !== 'market') {
    throw Error('打包后的服务端未正确结算卡片和集市')
  }
  for (const name of ['lobby', 'match']) {
    const track = await fetch('./assets/music/' + name + '.mp3')
    if (!track.ok || (await track.arrayBuffer()).byteLength < 1024) throw Error('缺少音乐 ' + name)
  }
  return {
    webgl, mode: webgl ? '3D' : '2D', maxRounds: state.maxRounds,
    cards: Object.keys(state.catalog).length, building: state.board[4].building,
  }
}
