const { avatars, teams, tokens, viewModel } = require('./view')
const { createScene, project } = require('./island')
const Sound = require('./sound')

const SERVER = 'tide:server'
const PROFILE = 'tide:profile'
// 每个服务器单独保存会话。分享链接只带房间号，不能指定目标服务器。
const sessionKey = server => 'tide:session:' + server
const toast = title => wx.showToast({ title, icon: 'none', duration: 2400 })
const input = e => e.detail.value
const dataset = e => e.currentTarget.dataset
const validCode = code => /^\d{6}$/.test(code)
const labels = (room, angle) => room.tiles.map(tile => ({ id: tile.id, ...project(tile, angle) }))

function post(server, route, data, ok, fail) {
  return wx.request({
    url: server + '/api/' + route, method: 'POST', data,
    header: { 'content-type': 'application/json' },
    timeout: route === 'state' ? 25000 : 12000,
    success(res) {
      const reply = res.data || {}
      if (res.statusCode !== 200 || !(reply.ok || (reply.state && reply.me && reply.token))) {
        fail(res.statusCode, reply.error || '服务器响应异常，请检查服务地址')
        return
      }
      ok(reply)
    },
    fail() { fail(0, '连接失败，请检查网络和服务器地址') }
  })
}

Page({
  data: {
    faces: avatars, teams, roundOptions: [10, 20, 30, 0], name: '', avatar: 0, code: '',
    server: '', draft: '', joining: false, savedCode: '', busy: false, offline: false,
    room: null, pieces: [], sheet: '', selection: 0, seconds: 0, moving: false,
    sound: {}, world: false, labels: [], angle: 0, targetIndex: -1
  },

  onLoad(query) {
    this.audio = new Sound(wx)
    const profile = wx.getStorageSync(PROFILE) || {}
    const server = wx.getStorageSync(SERVER) || getApp().globalData.server
    const code = validCode(query.code) ? query.code : ''
    const session = wx.getStorageSync(sessionKey(server)) || {}
    this.setData({
      sound: this.audio.settings, world: !!wx.createSelectorQuery && !wx.getStorageSync('tide:flat'),
      server, name: profile.name || '船长' + Math.floor(1000 + Math.random() * 9000),
      avatar: profile.avatar || 0, savedCode: session.code || '', joining: !!code, code
    })
  },

  onShow() {
    this._visible = true
    this.audio.show(true)
    this.draw()
    clearInterval(this._clock)
    this._clock = setInterval(() => this.tick(), 500)
    this.tick()
    this.poll(true)
  },
  onHide() {
    this._visible = false
    this.audio.show(false)
    if (this._scene) this._scene.pause()
    this.stopPoll()
    clearInterval(this._clock)
    this.stopMove()
  },
  onUnload() {
    this.onHide()
    this.releaseScene()
    this.audio.destroy()
    this._destroyed = true
  },
  onShareAppMessage() {
    const room = this.data.room
    const code = room && room.phase === 'lobby' ? room.code : ''
    return {
      title: code ? '来晴湾群岛一起掷骰！房间 ' + code : '潮汐大亨 · 晴湾群岛',
      path: '/pages/game/index' + (code ? '?code=' + code : '')
    }
  },
  tick() {
    if (!this.data.room || this.data.room.phase !== 'playing') return
    const seconds = Math.max(0, Math.ceil((this._deadline - Date.now()) / 1000))
    if (seconds !== this.data.seconds) this.setData({ seconds })
  },

  activateAudio() { this.audio.begin() },
  setAudio(e) {
    this.setData({ sound: this.audio.change(dataset(e).pref, input(e)) })
    if (dataset(e).pref === 'effects') this.audio.play('tap')
  },
  releaseScene() {
    this._sceneId = null
    if (this._scene) this._scene.destroy()
    this._scene = null
  },
  flatMap() {
    this.releaseScene()
    this.setData({ world: false })
    toast('3D 暂不可用，已切换平面地图')
  },
  draw(motion) {
    const { room, world, angle } = this.data
    if (!this._visible || !world || !room || room.phase !== 'playing') return
    if (this._scene) {
      try { this._scene.update(room, angle, motion) }
      catch { this.flatMap() }
      return
    }
    if (this._sceneId) return
    const id = this._sceneId = {}
    wx.createSelectorQuery().in(this).select('#harbour').fields({node:true, size:true}).exec(result => {
      if (this._sceneId !== id) return
      this._sceneId = null
      try {
        const {node, width} = result[0]
        const ratio = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : 2
        this._scene = createScene(node, width*ratio)
        this.draw()
      } catch { this.flatMap() }
    })
  },
  rotate() {
    const angle = (this.data.angle + 1) % 4
    this.setData({angle, labels: labels(this.data.room, angle)}, () => this.draw())
  },
  toggleMap() {
    this.releaseScene()
    const world = !this.data.world
    wx.setStorageSync('tide:flat', !world)
    this.setData({ world }, () => this.draw())
  },

  editName(e) { this.setData({ name: input(e) }) },
  editCode(e) { this.setData({ code: input(e).replace(/\D/g, '').slice(0, 6) }) },
  editServer(e) { this.setData({ draft: input(e) }) },
  changeMode(e) { this.setData({ joining: dataset(e).mode === 'join' }) },
  openSheet(e) {
    const { sheet, index } = dataset(e)
    this.audio.play('tap')
    this.setData({ sheet, selection: Number(index || 0), draft: this.data.server, targetIndex: -1 })
  },
  closeSheet() { this.setData({ sheet: '' }) },
  noop() {},
  saveServer() {
    const server = this.data.draft.trim().replace(/\/+$/, '') || getApp().globalData.server
    if (!/^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?(?:\/[a-zA-Z0-9._~-]+)*$/.test(server)) {
      return toast('请输入完整的 HTTP 或 HTTPS 服务地址')
    }
    wx.setStorageSync(SERVER, server)
    const saved = wx.getStorageSync(sessionKey(server)) || {}
    this.setData({ server, savedCode: saved.code || '', sheet: '' })
  },
  copyCode() { wx.setClipboardData({ data: this.data.room.code }) },
  chooseAvatar(e) {
    const avatar = Number(dataset(e).index)
    if (this.data.room) return this.act('avatar', { avatar })
    this.setData({ avatar })
  },
  resume() {
    const saved = wx.getStorageSync(sessionKey(this.data.server))
    if (saved && saved.token) this.send('state', saved)
    else this.clearRoom()
  },
  enter() {
    const { joining, code, savedCode, avatar } = this.data
    const name = this.data.name.trim()
    if (!name) return toast('请填写昵称')
    if (joining && !validCode(code)) return toast('请输入六位房间号')
    if (joining && code === savedCode) return this.resume()
    const submit = () => {
      const profile = { name, avatar }
      wx.setStorageSync(PROFILE, profile)
      this.send(joining ? 'join' : 'create', joining ? { ...profile, code } : profile)
    }
    if (!savedCode) return submit()
    wx.showModal({
      title: '切换房间？',
      content: '成功进入新房后将覆盖本机 ' + savedCode + ' 房间的续玩记录。',
      confirmText: '继续', success: result => { if (result.confirm) submit() }
    })
  },
  pickTeam(e) { this.act('team', { playerId: dataset(e).id, team: Number(input(e)) + 1 }) },
  rounds(e) { this.act('rounds', { maxRounds: Number(dataset(e).value) }) },
  ready() { this.act('ready', { ready: !this.data.room.self.ready }) },
  kick(e) {
    const { id, name } = dataset(e)
    const session = this._session
    wx.showModal({
      title: '移出房间？', content: '确认将 ' + name + ' 移出当前房间。', confirmText: '移出',
      success: result => { if (result.confirm && session === this._session) this.act('kick', { playerId: id }) }
    })
  },
  leave() {
    const session = this._session
    const playing = this.data.room.phase === 'playing'
    if (this.data.offline) {
      return wx.showModal({
        title: '连接中断', confirmText: '返回入口',
        content: '暂时返回入口并保留续玩记录？恢复网络后可重新连接这间房。',
        success: result => { if (result.confirm && session === this._session) this.clearRoom(true) }
      })
    }
    wx.showModal({
      title: '离开房间？', confirmText: '离开',
      content: playing ? '离开后将永久由机器人接管。暂时离开请直接关闭小程序，稍后可续玩。' : '离开后将清除本机的续玩记录。',
      success: result => {
        if (!result.confirm || session !== this._session) return
        if (!playing && this.data.room.phase === 'playing') return this.leave()
        this.act('leave')
      }
    })
  },
  action(e) {
    const { type, card, turn, building } = dataset(e)
    if (turn !== undefined && Number(turn) !== this.data.room.turn) return toast('回合已变化')
    const params = {}
    if (building) params.building = building
    if (card) params.card = card
    if (type === 'card') {
      const offer = this.data.room.hand.find(item => item.card === card)
      if (!offer || !offer.available) return toast(offer ? offer.reason : '手牌已变化')
      if (offer.target !== 'none') {
        const target = offer.options[this.data.targetIndex]
        if (!target) return toast(offer.targetLabel)
        params.target = target.value
      }
    }
    this.act(type, params)
  },
  chooseTarget(e) { this.setData({ targetIndex: Number(dataset(e).index) }) },
  act(type, data) {
    const room = this.data.room
    if (!room || !this._session) return
    if (this.data.offline) return this.retry()
    const payload = { ...this._session, type, ...data }
    if (room.phase === 'playing') payload.turn = room.turn
    this.send('action', payload)
  },
  clearRoom(keepSession = false) {
    this.stopPoll()
    this.stopMove()
    this.releaseScene()
    this.audio.scene('home')
    const savedCode = keepSession ? this._session.code : ''
    if (!keepSession) wx.removeStorageSync(sessionKey(this.data.server))
    this._session = null
    this._move = null
    this._version = null
    this.setData({ room: null, pieces: [], sheet: '', savedCode, busy: false, offline: false })
  },

  // 操作只发送一次。响应丢失时重新获取权威状态，避免重复结算。
  send(route, body) {
    if (this.data.busy) return
    this.stopPoll()
    this.setData({ busy: true })
    post(this.data.server, route, body, reply => {
      if (this._destroyed) return
      if (body.type === 'leave') return this.clearRoom()
      if (!this._session) {
        this._session = { code: reply.state.code, token: reply.token }
        wx.setStorageSync(sessionKey(this.data.server), this._session)
      }
      this.setData({ busy: false, sheet: '' })
      this.receive(reply)
      if (['shop', 'buy', 'upgrade', 'rebuild', 'card'].includes(body.type)) this.audio.play('coin')
      if (body.type === 'avatar') {
        wx.setStorageSync(PROFILE, { name: this.data.name, avatar: body.avatar })
        this.setData({ avatar: body.avatar })
      }
      this.poll()
    }, (status, message) => {
      if (this._destroyed) return
      this.setData({ busy: false, offline: !status && !!this._session })
      if (body.token && (status === 401 || status === 404)) this.clearRoom()
      else this.poll(true)
      toast(message)
    })
  },
  stopPoll() {
    clearTimeout(this._nextPoll)
    const request = this._request
    this._request = null
    if (request) request.abort()
  },
  retry() {
    this.stopPoll()
    this.poll(true)
  },
  poll(force) {
    if (!this._visible || !this._session || this.data.busy || this._request) return
    const body = { ...this._session }
    if (!force) body.since = this._version
    const request = post(this.data.server, 'state', body, reply => {
      if (request !== this._request) return
      this._request = null
      this.receive(reply)
      this._nextPoll = setTimeout(() => this.poll(), 50)
    }, (status, message) => {
      if (request !== this._request) return
      this._request = null
      if (status === 401 || status === 404) {
        this.clearRoom()
        return toast(message)
      }
      this.setData({ offline: true })
      this._retryDelay = Math.min(10000, (this._retryDelay || 500) * 2)
      this._nextPoll = setTimeout(() => this.poll(true), this._retryDelay)
    })
    this._request = request
  },
  receive({ state, me }) {
    if (state.code !== this._session.code || state.version < this._version) return
    this._retryDelay = 0
    this._deadline = Date.now() + state.deadline - state.now
    if (this.data.offline) this.setData({ offline: false })
    if (state.version === this._version) return this.tick()
    const room = viewModel(state, me)
    const old = this.data.room
    const changed = !old || old.phase !== room.phase
    const move = state.lastMove
    const animate = this._visible && !changed && room.phase === 'playing' && move &&
      move.turn === room.turn && this._move !== move.turn
    this._version = state.version
    this._move = move ? move.turn : null
    const patch = { room }
    const transactional = ['plans','rebuild','shop','hand'].includes(this.data.sheet)
    if (changed || (transactional && (old.turn !== room.turn || old.step !== room.step ||
        old.usedCard !== room.usedCard || old.canRebuild !== room.canRebuild || old.shopOpen !== room.shopOpen))) patch.sheet = ''
    if (changed || animate || old.turn !== room.turn) this.stopMove()
    if (!this.data.moving) patch.pieces = tokens(room.players, animate ? move.playerId : '', animate ? move.from : 0)
    if (changed) {
      this.audio.scene(room.phase)
      if (room.phase === 'finished') this.audio.play('win')
      if (room.phase !== 'playing') this.releaseScene()
    }
    if (room.phase === 'playing') {
      patch.labels = labels(room, this.data.angle)
      if (room.self.active && (changed || old.turn !== room.turn)) this.audio.play('turn')
    }
    this.setData(patch, () => this.draw(animate ? {id: move.playerId, pos:move.from} : null))
    if (changed) wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    this.tick()
    if (animate) this.animate(move)
  },
  animate(move) {
    let count = 0
    this.audio.play('roll')
    this.setData({ moving: true })
    const advance = () => {
      count++
      if (count > move.steps) return this.stopMove()
      const pieces = tokens(this.data.room.players, move.playerId, (move.from + count) % 28)
      this.audio.play('step')
      this.draw({id: move.playerId, pos: (move.from + count) % 28, from:(move.from+count-1)%28})
      this.setData({ pieces })
      this._frame = setTimeout(advance, 100)
    }
    this._frame = setTimeout(advance, 350)
  },
  stopMove() {
    clearTimeout(this._frame)
    if (this.data.moving) this.setData({ moving: false, pieces: tokens(this.data.room.players) })
  }
})
