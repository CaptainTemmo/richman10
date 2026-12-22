import { icon, avatar, circle, coin, colors, cards, number, esc, team, itemArt, musicButton } from './ui.js'
import { showIsland } from './board3d.js'
import { play } from './audio.js'

const specials = {
  start: ['flag','经过或停留可获得 2,000 现金并抽一张卡。停在这里还能选购一张卡。'],
  shop: ['bonus','免费抽一张卡，还可选购一张卡。最多持有 5 张。'],
  chance: ['help','打开漂流瓶，可能收获现金或道具，也可能遇上额外开支。'],
  bank: ['bank','抵达银行，获得 1,500 现金。'],
  park: ['park','获得一层护盾，抵消下一笔租金。']
}

export function position(id) {
  if (id < 7) return [0, 7-id]
  if (id < 14) return [id-7, 0]
  if (id < 21) return [7, id-14]
  return [28-id, 7]
}

function estate(tile, owner) {
  if (tile.type !== 'land') return icon(specials[tile.type][0])
  if (!owner) return `<span>${coin}${tile.price}</span>`
  return `<span class="owned">${avatar(owner.avatar)}<b>${'★'.repeat(tile.level)}</b></span>`
}

function board(s) {
  const tiles = s.board.map(t => {
    const [x,y] = position(t.id)
    const owner = s.players.find(p=>p.id===t.ownerId)
    const kind=t.size==='large'?'large':t.size==='small'?'small':''
    const marker=t.barrierTeam?'浮标':owner ? t.level+'级' : kind==='large'?'大':''
    return `<button data-act="tile" data-id="${t.id}" class="tile ${t.type} ${kind} ${owner?'built':''}"
      style="grid-column:${x+1};grid-row:${y+1};--team:${colors[(owner?.team||1)-1]}" title="${esc(t.name)}">
      ${estate(t,owner)}<strong>${esc(t.name)}</strong>${marker?`<em>${esc(marker)}</em>`:''}
      <small>${owner?('租 '+t.rent):t.price||''}</small>
    </button>`
  }).join('')
  const players = s.players.filter(p=>!p.out)
  const pawns = players.map(p => {
    const [x,y] = position(p.pos)
    const group = players.filter(o=>o.pos===p.pos)
    const index = group.indexOf(p)
    const row = Math.floor(index/3)
    const columns = Math.min(group.length-row*3,3)
    const size = group.length===1 ? 7.8 : group.length===2 ? 5.5 : 3.85
    const dx = (index%3-(columns-1)/2)*size
    const dy = group.length>3 ? (row-.5)*size : 0
    return `<div class="pawn ${s.activeId===p.id?'current':''}" data-player="${p.id}" style="--team:${colors[p.team-1]};--piece:${size}%;left:${(x+.5)*12.5+dx}%;top:${(y+.5)*12.5+dy}%">
      <div>${avatar(p.avatar)}</div></div>`
  }).join('')
  return `<div class="board">
    <div class="lens"><button data-camera="-1" title="左转">${icon('back')}</button><button class="swap-view" data-camera="toggle">全景</button><button data-camera="1" title="右转">${icon('back')}</button><button data-camera="reset" title="重置镜头">${icon('rotate')}</button></div>
    <div class="island"><div class="sparkle"></div><div class="dice-set"></div></div>
    ${tiles}${pawns}
  </div>`
}

function roster(s, me) {
  return `<aside class="roster">${s.players.map(p=>`
    <button data-act="player" data-id="${p.id}" class="player ${p.id===s.activeId?'active':''} ${p.out?'out':''}" style="--team:${colors[p.team-1]}">
      <div class="mini-face">${avatar(p.avatar)}<b>${p.team}</b></div>
      <div><strong>${esc(p.name)}${p.id===me?'（我）':''}</strong>
      <span>${p.out ? '已破产' : coin + number(p.money)}</span></div>
      <i>${p.anchored?icon('slow'):''}${p.shield?icon('shield'):''}${p.bot?icon('bot'):p.online?'':'离线'}</i>
    </button>`).join('')}</aside>`
}

function controls(s, me, current) {
  const mine = me.id === current.id && !me.out
  const tile = s.board[current.pos]
  const trade = ['buy','upgrade'].includes(s.step)
  const actions = {
    roll: icon('dice') + (s.playedCard==='boost'?'掷双骰':'掷骰子'),
    buy: (tile.size==='large'?'选建 ':'购地 ') + coin + number(s.buyCost??tile.price),
    upgrade: '升级 ' + coin + number(s.upgradeCost??tile.upgrade),
    end: icon('check') + '结束回合'
  }
  const prompts = {
    roll: s.playedCard ? '已使用' + cards[s.playedCard][0] + (s.playedCard==='pilot'?' · '+s.playedTarget+' 点':'') : me.anchored?'已抛锚 · 本次只能前进 1 格':me.cards.length ? '掷骰前可使用一张卡' : '掷骰前往下一个地点',
    buy: tile.name + (tile.size==='large'?' · 大地产，选择经营项目':' · 预计租金 ' + number(tile.nextRent??tile.price/2)),
    upgrade: tile.name + ' · 升级后租金 ' + number(tile.nextRent??tile.rent*2),
    end: s.logs.at(-1)
  }
  return `<aside class="dashboard">
    <div class="turn-info">
      <div class="turn-label">${avatar(current.avatar)}<strong>${mine?'你的回合':esc(current.name)+' 的回合'}</strong><b>${icon('clock')}<span id="timer"></span></b></div>
      <div class="prompt">${mine?esc(prompts[s.step]):esc(s.logs.at(-1))}</div>
      <div class="actions">
        ${mine ? `${trade?'<button data-act="end" class="soft">放弃</button>':''}
        ${s.canRebuild?'<button data-act="rebuild" class="soft">改建</button>':''}
        ${s.shopOpen?'<button data-act="shop" class="soft">购卡</button>':''}
        <button data-act="${s.step}" class="big gold">${actions[s.step]}</button>` :
        `<div class="waiting">${me.out?'破产观战中':current.bot?'机器人行动中':'等待对手操作'}<i></i></div>`}
      </div>
    </div>
    <div class="hand">
      <h3>${icon('card')} 我的手牌 <small>${me.cards.length}/5</small></h3>
      <div class="cards">${me.cards.map(c=>`<button data-act="inspectCard" data-id="${c}" class="card" style="--card:${cards[c][2]}" title="${cards[c][1]}">${itemArt(c)}<b>${cards[c][0]}</b></button>`).join('') || '<small>暂无手牌</small>'}</div>
    </div>
    <button class="logbook" data-act="log">
      <h3>${icon('log')} 航海日志 ${icon('next')}</h3>
      <div>${s.logs.slice(-4).map(l=>`<p>${esc(l)}</p>`).join('')}</div>
    </button>
  </aside>`
}

export function match(s, me) {
  const self = s.players.find(p=>p.id===me)
  const current = s.players.find(p=>p.id===s.activeId)
  return `<div class="match">
    <header class="match-bar">
      ${circle('leave','back','退出房间')}
      <b>${esc(s.map)}</b><span>${s.maxRounds===0?`无限 · 第 ${s.round} 轮`:`第 ${s.round} / ${s.maxRounds} 轮`}</span>
      <button class="room-code" data-act="copy">房间 ${s.code} ${icon('copy')}</button>
      <div class="tools">${musicButton()}${circle('scores','crown','队伍总资产')}${circle('log','log','航海日志')}${circle('rules','help','玩法说明')}${circle('settings','gear','设置')}</div>
    </header>
    ${roster(s,me)}${board(s)}${controls(s,self,current)}
  </div>`
}

export function scoreTable(state) {
  const unlimited = state.maxRounds===0
  const remaining = new Set(state.players.filter(p=>!p.out).map(p=>p.team)).size
  const summary = unlimited ? `<p>还剩 ${remaining} 支队伍，最后一支未破产的队伍获胜。</p>` : ''
  return summary + state.scores.map(row => {
    const players = state.players.filter(p=>p.team===row.team)
    const members = players.map(p=>esc(p.name)).join('、')
    const alive = players.filter(p=>!p.out).length
    const status = unlimited ? `<br><small>${alive?'在场 '+alive+' / '+players.length:'全队破产'}</small>` : ''
    return `<div class="score">${team(row.team)}<div>${members}${status}</div><strong>${coin} ${number(row.assets)}</strong></div>`
  }).join('')
}

export function tileInfo(s, id) {
  const t = s.board[id]
  if (specials[t.type]) return `<div class="detail-icon">${icon(specials[t.type][0])}</div><p>${specials[t.type][1]}</p>`
  const p = s.players.find(q=>q.id===t.ownerId)
  const large=t.size==='large'
  const label=large?'大地产 · '+(s.buildings?.[t.building]?.name??'可选三种项目'):'小地产 · '+(t.district??'住宅区')+(t.bonus?' · 连锁 +25%':'')
  return `<div class="owner">${itemArt(large?'large':'small')}${esc(label)}</div>
    <div class="owner">${p?avatar(p.avatar)+esc(p.name)+team(p.team):'待售'} ${t.barrierTeam?' · '+team(t.barrierTeam)+' 浮标':''}</div>
    <p>地价 ${coin} ${number(t.price)}　升级费 ${coin} ${number(t.upgrade)}</p>
    ${large&&!p?'':`<div class="prices">${[1,2,3].map(level=>`<div class="${level===t.level?'here':''}"><b>${large?level+' 级':['小屋','别墅','公寓'][level-1]}租金</b>${number(t.rents?.[level-1]??t.price/2 * 2**(level-1))}</div>`).join('')}</div>`}
    ${large?t.plans.map(plan=>`<p>${esc(plan.name)} · ${esc(plan.description)}<br><small>各级租金　${plan.rents.map(number).join(' / ')}</small></p>`).join(''):'<p>同一队伍购齐街区两处小地产，两处租金各增加 25%。</p>'}`
}

export function playerInfo(s, id) {
  const p = s.players.find(q=>q.id===id)
  const properties = s.board.filter(t=>t.ownerId===id)
  return `<div class="owner">${avatar(p.avatar)} ${team(p.team)} ${p.bot?'机器人':p.online?'在线':'离线'} ${p.shield?'· 护盾生效中':''}</div>
    <p>现金 ${coin} ${number(p.money)}　 总资产 ${coin} ${number(p.assets)}</p>
    <p>手牌 ${p.cardCount} 张　 地产 ${properties.length} 处</p>
    <div class="lots">${properties.map(t=>`<button class="soft" data-act="tile" data-id="${t.id}">${esc(t.name)} · ${t.level} 级</button>`).join('')}</div>`
}

function face(n) {
  const pips = [[5], [1,9], [1,5,9], [1,3,7,9], [1,3,5,7,9], [1,3,4,6,7,9]]
  return `<div class="die">${pips[n-1].map(index=>`<i style="grid-area:${Math.ceil(index/3)} / ${1+(index-1)%3}"></i>`).join('')}</div>`
}

export function animate(s, old) {
  const board = document.querySelector('.board')
  const rendered=showIsland(board,s,old)
  const move = s.lastMove
  if (!move || move.turn === old?.lastMove?.turn || !old || !s.diceFaces.length ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return
  board.querySelector('.dice-set').innerHTML = s.diceFaces.map(face).join('')
  if(rendered)return
  const pawn = board.querySelector(`[data-player="${move.playerId}"]`)
  if (!pawn) return
  play('roll')
  board.parentElement.classList.add('moving')
  const interval = Math.min(145, 1180/move.steps)
  const left = pawn.style.left
  const top = pawn.style.top
  function walk(i) {
    if (!pawn.isConnected) return
    const [x,y] = position((move.from + i) % 28)
    pawn.style.left = i===move.steps ? left : (x+.5)*12.5 + '%'
    pawn.style.top = i===move.steps ? top : (y+.5)*12.5 + '%'
    if (i) {
      play('step')
      pawn.animate([{transform:'translateY(0)'},{transform:'translateY(-32%)'},{transform:'translateY(0)'}],interval)
    }
    if (i < move.steps) setTimeout(()=>walk(i+1), i===0 ? 560 : interval)
    else board.parentElement.classList.remove('moving')
  }
  walk(0)
}
