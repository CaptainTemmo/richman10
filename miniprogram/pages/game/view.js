const avatars = ['海鸥', '橘猫', '海獭', '柴犬', '企鹅', '兔子'].map((name, index) => ({
  name, index, image: '/assets/avatar-' + index + '.png'
}))
const colors = ['#1985ef', '#f36454', '#16ad88', '#a26bf0', '#f5a31d', '#f05c9b']
const teams = colors.map((_, i) => '第 ' + (i + 1) + ' 队')
const sprites = ['shield','boost','slow','bonus','pilot','barrier','upgrade','storm',
  'toll','anchor','clean','trade','draw','coupon','small','large']
const stages = ['空地', '小屋', '别墅', '公寓']
const targetLabels = { dice: '选择骰子点数', tile: '选择地块', player: '选择对手' }
function sprite(id) {
  const index = sprites.indexOf(id)
  return { left: -100 * (index % 4), top: -100 * Math.floor(index / 4) }
}
const specials = {
  start: ['起点', '经过或停靠可领取 2,000，并补一张卡。'],
  chance: ['机会', '触发一次随机事件。'],
  shop: ['商店', '免费抽一张卡，还可选购一张卡。'],
  bank: ['银行', '领取 1,500 现金。'],
  park: ['公园', '获得护盾，抵消下一次租金。']
}
const stepLabels = { roll: '等待掷骰', buy: '考虑购地', upgrade: '考虑升级', end: '即将结束回合' }
const pips = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
const money = value => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function position(id) {
  if (id <= 7) return [0, 7 - id]
  if (id <= 14) return [id - 7, 0]
  if (id <= 21) return [7, id - 14]
  return [28 - id, 7]
}

// 同格时排成两行，六名玩家处于起点时仍能逐个区分。
function tokens(players, movingId, progress) {
  const groups = {}
  players.forEach(player => {
    if (player.out) return
    const pos = player.id === movingId ? progress : player.pos
    if (!groups[pos]) groups[pos] = []
    groups[pos].push(player)
  })
  return Object.keys(groups).reduce((list, key) => {
    const group = groups[key]
    const [x, y] = position(Number(key))
    group.forEach((p, i) => {
      const row = Math.floor(i / 3)
      const columns = Math.min(3, group.length - row * 3)
      const size = group.length === 1 ? 6.4 : group.length === 2 ? 5.2 : 3.9
      list.push({
        id: p.id, image: avatars[p.avatar].image, color: colors[p.team - 1],
        left: x * 12.5 + 6.25 + (i % 3 - columns / 2) * size,
        top: y * 12.5 + 12 - size * ((group.length > 3 ? 2 : 1) - row),
        size
      })
    })
    return list
  }, [])
}

function viewModel(state, me) {
  const host = state.hostId === me
  const byId = {}
  const players = state.players.map(p => {
    const isHost = p.id === state.hostId
    const player = {
      ...p, host: isHost, mine: p.id === me, active: p.id === state.activeId,
      color: colors[p.team - 1], image: avatars[p.avatar].image,
      status: p.bot ? '机器人' : !p.online ? '离线' : isHost ? '房主' : p.ready ? '已准备' : '未准备',
      balance: money(p.money), total: money(p.assets)
    }
    byId[p.id] = player
    return player
  })
  const self = byId[me]
  const active = byId[state.activeId]
  const tiles = state.board.map(t => {
    const [x, y] = position(t.id)
    const owner = byId[t.ownerId]
    const visitors = players.filter(p => p.pos === t.id && !p.out)
    const special = specials[t.type]
    const large = t.size === 'large'
    const property = large ? '大地产' : t.size === 'small' ? '小地产' : ''
    const building = large ? (t.building ? state.buildings[t.building].name : '待开发') : stages[t.level]
    let detail = special ? special[1] : large
      ? '可建旅馆、船厂或集市 · 地价 ' + money(t.price)
      : t.district + ' · 首级租金 ' + money(t.nextRent)
    if (owner) detail = owner.name + ' · ' + t.level + ' 级 · 租金 ' + money(t.rent)
    const plans = t.plans.map(plan => ({
      ...plan, chosen: plan.id === t.building, rates: plan.rents.map(money).join(' / ')
    }))
    return {
      ...t, left: x * 12.5, top: y * 12.5, color: owner ? owner.color : '',
      current: !!active && active.pos === t.id, count: visitors.length,
      visitors: visitors.map(p => p.name).join('、'), detail,
      label: special ? special[0] : large ? (t.building ? building.slice(-2) : '大地产') : t.name,
      value: special ? '' : owner ? owner.team + '队 ' + t.level + '级' : String(t.price),
      priceTag: special ? special[0] : owner ? building.slice(-2) + t.level : (large ? '大' : '') + t.price,
      large, property, building, plans, rates: t.rents.map(money).join(' / '),
      sprite: sprite(t.size || 'small'), stars: '★'.repeat(t.level)
    }
  })
  const catalog = Object.keys(state.catalog).map(id => {
    const offer = state.catalog[id]
    const unavailable = self.cards.length === 5 ? '手牌已满' : self.money < offer.price ? '现金不足' : ''
    return { ...offer, unavailable, sprite: sprite(id), targetLabel: targetLabels[offer.target] || '' }
  })
  const hand = self.cards.map((card, i) => ({
    ...catalog.find(item => item.id === card), card, index: i
  }))
  const unlimited = state.maxRounds === 0
  const scores = state.scores.map(score => {
    const members = players.filter(p => p.team === score.team)
    return {
      ...score, color: colors[score.team - 1], total: money(score.assets),
      members: members.map(p => p.name).join('、'),
      remaining: members.filter(p => !p.out).length,
      won: state.winnerTeams.includes(score.team)
    }
  })
  let waiting = ''
  if (players.length < 2) waiting = '邀请好友或添加机器人即可开局'
  else if (players.every(p => p.team === self.team)) waiting = '至少需要两支不同的队伍'
  else if (players.some(p => !p.online && !p.bot)) waiting = '等待离线玩家返回'
  else if (players.some(p => !p.ready)) waiting = '等待所有玩家准备'
  return {
    code: state.code, phase: state.phase, map: state.map, players, host, self, active: active || null,
    round: state.round, maxRounds: state.maxRounds, waiting, step: state.step, turn: state.turn,
    unlimited, teamsInPlay: scores.filter(s => s.remaining).length,
    roundLimit: unlimited ? '无限' : state.maxRounds + ' 轮',
    roundTitle: '第 ' + state.round + (unlimited ? ' 轮 · 无限' : ' / ' + state.maxRounds + ' 轮'),
    stepLabel: stepLabels[state.step] || '', dice: state.dice, tiles, hand, usedCard: state.usedCard,
    catalog, canRebuild: state.canRebuild, shopOpen: state.shopOpen,
    buyCost: money(state.buyCost), upgradeCost: money(state.upgradeCost),
    steps: state.lastMove && state.lastMove.turn === state.turn ? state.lastMove.steps : 0,
    played: state.playedCard ? state.catalog[state.playedCard].name +
      (state.playedCard === 'pilot' ? ' · ' + state.playedTarget + ' 点' : '') : '',
    diceFaces: (state.diceFaces || []).map((face, id) => ({ id, pips: pips[face - 1] })),
    spot: active ? tiles[active.pos] : null, logs: state.logs.slice().reverse().map((text, id) => ({ id, text })), scores,
    winners: state.winnerTeams.map(n => '第 ' + n + ' 队').join('、'),
    faces: avatars.map(face => ({
      ...face, taken: players.some(p => !p.mine && p.avatar === face.index)
    }))
  }
}

module.exports = { avatars, teams, tokens, viewModel, position }
