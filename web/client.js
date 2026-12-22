// Authentication stays in the body of requests. Room codes can be shared independently.
const native = ['android', 'ios'].includes(window.TIDE_PLATFORM) ||
  location.protocol === 'capacitor:' || window.Capacitor?.isNativePlatform?.()
export const defaultServer = window.TIDE_SERVER || (native ? '' : location.origin)
export function read(key, fallback, scope = localStorage) {
  try { return JSON.parse(scope.getItem('tide.' + key)) ?? fallback }
  catch { return fallback }
}

export function write(key, data, scope = localStorage) {
  try { scope.setItem('tide.' + key, JSON.stringify(data)) }
  catch { /* Private browsing may not allow storage. */ }
}

export function validateServer(value) {
  if (!value.trim()) return defaultServer
  let url
  try { url = new URL(value.trim()) } catch { throw Error('请输入完整的服务器地址') }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !['http:', 'https:'].includes(url.protocol)) throw Error('请输入以 http 或 https 开头的服务器地址，去掉路径')
  if (url.protocol !== 'https:' && (native || location.protocol === 'https:')) throw Error('请使用 HTTPS 服务器')
  return url.origin
}

// A native client can be pointed at a different server. Only use known data
// types for identifiers, styling and actions. Escape display strings at render.
function gameResponse({state:s, token, me}) {
  const integer = Number.isSafeInteger
  const validCard = c => ['boost','shield','slow','bonus','pilot','barrier','anchor','toll','trade','upgrade','storm','clean','draw','coupon'].includes(c)
  const validTeam = n => integer(n) && n>=1 && n<=6
  return s && typeof token==='string' && typeof s.code==='string' && /^\d{6}$/.test(s.code) &&
    ['lobby','playing','finished'].includes(s.phase) &&
    [s.version,s.round,s.maxRounds,s.turn,s.now,s.deadline].every(integer) &&
    s.players.length<=6 && s.players.some(p=>p.id===me) &&
    s.players.every(p=>typeof p.id==='string' && /^p\d+$/.test(p.id) &&
      typeof p.name==='string' && validTeam(p.team) && validTeam(p.avatar+1) &&
      [p.pos,p.money,p.assets,p.cardCount].every(integer) && p.cards.every(validCard)) &&
    (s.phase!=='playing' || (s.players.some(p=>p.id===s.activeId) && ['roll','buy','upgrade','end'].includes(s.step))) &&
    (!s.playedCard || validCard(s.playedCard)) && s.diceFaces.every(validTeam) &&
    (!s.catalog || Object.values(s.catalog).every(c => validCard(c.id) && integer(c.price) &&
      Array.isArray(c.options) && c.options.every(o=>typeof o.label==='string'))) &&
    s.board.length===28 && s.board.every((t,i)=>t.id===i && typeof t.name==='string' &&
      ['land','start','park','bank','shop','chance'].includes(t.type) &&
      [t.price,t.rent,t.upgrade,t.level].every(integer) && t.level>=0 && t.level<=3 &&
      (!t.plans || t.plans.every(plan=>['hotel','market','yard'].includes(plan.id) && plan.rents.every(integer)))) &&
    s.scores.every(row=>validTeam(row.team) && integer(row.assets)) &&
    (!s.lastMove || (s.players.some(p=>p.id===s.lastMove.playerId) &&
      [s.lastMove.steps,s.lastMove.from,s.lastMove.to].every(integer) && s.lastMove.steps<=12))
}

async function request(base, path, data, signal) {
  if (!base) throw Error('请在设置中填写联机服务器')
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, path === 'state' ? 23000 : 9000)
  try {
    const response = await fetch(base + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: data ? { 'Content-Type': 'application/json' } : {},
      body: data ? JSON.stringify(data) : undefined,
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit'
    })
    const result = await response.json()
    if (!response.ok || result.error) {
      throw Object.assign(Error(result.error || '服务器暂时不可用'), { status: response.status })
    }
    const simple = path==='health' || data?.type==='leave'
    if (!(simple ? result.ok===true : gameResponse(result))) throw Error('Invalid response')
    return result
  } catch (error) {
    if (error.status) throw error
    throw Error('无法连接服务器，请检查网络和服务器地址')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export function checkServer(base) { return request(base, 'health') }

export class RoomClient {
  base = read('server', '') || defaultServer
  state = null
  session = null
  me = null
  delay = 0
  poll = null
  disconnected = false
  // Each tab can be a separate local player. Native apps need storage across launches.
  storage = native || window.TIDE_PLATFORM === 'windows' ? localStorage : sessionStorage
  leaving = false

  constructor(events) { this.events = events }
  saved() { return read('session.' + this.base, null, this.storage) }

  async enter(mode, data) {
    const result = await request(this.base, mode, data)
    this.session = { code: result.state.code, token: result.token }
    this.me = result.me
    write('session.' + this.base, this.session, this.storage)
    this.receive(result.state)
    this.watch()
  }

  async act(type, params = {}) {
    const session = this.session
    if (!session) return
    const data = { ...session, type, turn: this.state.turn, ...params }
    this.leaving = type === 'leave'
    try {
      const result = await request(this.base, 'action', data)
      if (session !== this.session) return
      if (this.leaving) this.reset()
      else this.receive(result.state)
    } catch (err) {
      if (session !== this.session) return
      if (this.leaving && [401, 404].includes(err.status)) return this.reset()
      throw err
    } finally {
      this.leaving = false
    }
  }

  receive(state) {
    if (state.code !== this.session?.code || state.version <= (this.state?.version ?? -1)) return
    this.delay = state.now - Date.now()
    const previous = this.state
    this.state = state
    this.events.change(state, previous)
  }

  reset() {
    this.poll?.abort()
    this.session = this.me = this.state = this.poll = null
    this.disconnected = false
    write('session.' + this.base, null, this.storage)
    this.events.change(null)
  }

  async watch() {
    const session = this.session
    let wait = 500
    while (this.session === session) {
      this.poll = new AbortController()
      try {
        const { state } = await request(this.base, 'state', { ...session, since: this.state.version }, this.poll.signal)
        if (this.session !== session) return
        if (this.disconnected) this.events.network(false)
        this.disconnected = false
        wait = 500
        this.receive(state)
      } catch (error) {
        if (this.session !== session) return
        if ([401, 404].includes(error.status)) {
          this.reset()
          if (!this.leaving) this.events.expired(error.message)
          return
        }
        if (!this.disconnected) this.events.network(true)
        this.disconnected = true
        await new Promise(resolve => setTimeout(resolve, wait))
        wait = Math.min(5000, wait * 2)
      }
    }
  }
}
