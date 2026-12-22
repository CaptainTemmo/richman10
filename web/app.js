import { checkServer, defaultServer, read, RoomClient, validateServer, write } from './client.js'
import { avatar, cards, characters, colors, esc, home, icon, lobby, podium, team, itemArt, number, coin, musicButton } from './ui.js'
import { releaseIsland } from './board3d.js'
import { animate, match, playerInfo, tileInfo, scoreTable } from './match.js'
import * as sound from './audio.js'

const app = document.querySelector('#app')
const dialog = document.querySelector('#dialog')
const toast = document.querySelector('#toast')
const localDesktop = () => window.TIDE_PLATFORM === 'windows' && client.base === location.origin
const localHint = '当前房间仅限本机。跨设备联机请先在首页设置中连接同一台服务器。'
let profile = read('profile', {name: '晴湾船长', avatar: 0})
let selected = profile.avatar
let alertTimer
let working = false

function notify(message) {
  clearTimeout(alertTimer)
  toast.textContent = message
  toast.classList.add('visible')
  alertTimer = setTimeout(()=>toast.classList.remove('visible'), 2700)
}

function modal(title, contents, mode = '') {
  dialog.dataset.mode = mode
  dialog.innerHTML = `<header><h2>${esc(title)}</h2><button data-act="close" class="close" aria-label="关闭">${icon('close')}</button></header>${contents}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('input')?.focus()
}

function network(down) {
  document.body.classList.toggle('disconnected', down)
  if (down) notify('网络中断，正在重新连接…')
  else notify('连接已恢复')
}

const client = new RoomClient({change: render, network, expired: notify})
const self = () => client.state?.players.find(p=>p.id===client.me)

async function serverStatus() {
  const el = document.querySelector('#connection')
  if (!el) return
  const start = performance.now()
  try {
    await checkServer(client.base)
    el.innerHTML = icon('signal') + '已连接 · ' + Math.ceil(performance.now() - start) + ' ms'
    el.className = 'connected'
  } catch {
    el.innerHTML = icon('signal') + (client.base ? '连接失败 · 检查设置' : '设置服务器')
    el.className = 'offline'
  }
}

function render(state, old) {
  const phase = state?.phase || 'home'
  sound.setScene(phase)
  if (phase!=='playing') releaseIsland()
  const changed = state?.turn!==old?.turn || state?.step!==old?.step || state?.usedCard!==old?.usedCard || state?.settled!==old?.settled
  if (phase !== document.body.dataset.phase || (['card','plans','shop'].includes(dialog.dataset.mode) && changed)) dialog.close()
  document.body.dataset.phase = phase
  if (!state) {
    document.body.classList.remove('disconnected')
    app.innerHTML = home(profile)
    serverStatus()
  } else if (phase === 'lobby') {
    app.innerHTML = lobby(state, client.me)
    if (localDesktop()) {
      const note = document.createElement('small')
      note.className = 'desktop-hint'
      note.textContent = localHint
      app.querySelector('.seating').append(note)
    }
  } else if (phase === 'playing') {
    app.innerHTML = match(state, client.me)
    updateTime()
    if (old?.activeId!==client.me && state.activeId===client.me) sound.play('turn')
    if (old?.step!==state.step && state.step==='end' && ['buy','upgrade'].includes(old?.step)) sound.play('coin')
    animate(state, old)
  } else {
    app.innerHTML = podium(state, client.me)
    sound.play('win')
  }
}

function updateTime() {
  const el = document.querySelector('#timer')
  if (!el) return
  const seconds = Math.max(0, Math.ceil((client.state.deadline - Date.now() - client.delay)/1000))
  el.textContent = seconds + 's'
  el.parentElement.classList.toggle('urgent', seconds<=5)
}
setInterval(updateTime, 250)

function showProfile() {
  selected = self()?.avatar ?? profile.avatar
  modal('选择角色', `<form data-form="profile">
    ${client.state?'':`<label>玩家昵称<input name="name" required maxlength="10" value="${esc(profile.name)}" autocomplete="nickname"></label>`}
    <div class="choices">
      ${characters.map((name,i)=>{
        const taken = client.state?.players.some(p=>p.avatar===i && p.id!==client.me)
        return `<button type="button" data-act="pick" data-id="${i}" class="${i===selected?'selected':''}" ${taken?'disabled':''}>
          ${avatar(i)}<span>${taken?'已选':name}</span></button>`
      }).join('')}
    </div>
    <button class="big gold">确定</button>
  </form>`)
}

function showSettings() {
  const inRoom = !!client.state
  modal('游戏设置', `
    <button class="setting-row" data-act="music">背景音乐 <b>${sound.musicEnabled?'开启':'关闭'} ${icon(sound.musicEnabled?'music':'silent')}</b></button>
    <label class="volume">音乐音量<input type="range" min="0" max="100" step="1" value="${sound.musicVolume}"><output>${sound.musicVolume}%</output></label>
    <button class="setting-row" data-act="sound">游戏音效 <b>${sound.enabled?'开启':'关闭'} ${icon(sound.enabled?'speaker':'mute')}</b></button>
    <form data-form="settings">
      <label>联机服务器<input name="server" type="url" ${inRoom?'disabled':''} value="${esc(client.base)}" placeholder="https://game.example.com" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
      <small>${inRoom?'退出房间后可以更换服务器。':'好友需要连接同一个服务器才能加入房间。'}</small>
      ${inRoom ? '<button type="button" class="big blue" data-act="close">返回</button>' :
      `<div class="row">${defaultServer?'<button type="button" data-act="default" class="soft">恢复默认</button>':''}
      <button class="big blue">连接并保存</button></div>`}
    </form>
    ${client.disconnected?'<button class="soft" data-act="forget">放弃重连并返回首页</button>':''}
  `,'settings')
}

function showRules() {
  modal('玩法说明', `<div class="rules">
    <h3>${icon('crown')} 如何获胜</h3>
    <p>2 至 6 人联机，同队互免租金。一支队伍的所有成员都破产后才会被淘汰。场上只剩一支队伍时，该队立即获胜。</p>
    <p>无限模式没有轮数上限，直到其余队伍全部破产才结束。选择 10、20 或 30 轮时，若打完最后一轮仍有多支队伍，则现金和地产投入合计最高的队伍获胜。</p>
    <h3>${icon('dice')} 掷骰环岛</h3>
    <p>每人开局有 12,000 现金。顺时针前进，每次经过或停在晴湾港，获得 2,000 和一张卡。每步限时 30 秒，超时或掉线由机器人代玩。</p>
    <h3>${icon('home')} 买地升级</h3>
    <p>小地产可从小屋升为别墅和公寓，收取地价的 50%、100% 或 200%。同队购齐一个街区的两块地，两处租金各加 25%。无力支付费用时破产，地产重新开放。</p>
    <p>大地产能选建高租金的旅馆、过起点多抽卡的船厂，或每轮分红的集市。落在自己的大地产上可花地价的四分之一改建，保留建筑等级。</p>
    <p>拖动 3D 场景旋转视角，用鼠标滚轮或双指缩放。切到全景可查看所有地产，点地块能查看属性和各级租金。</p>
    <h3>${icon('card')} 使用道具</h3>
    <p>掷骰前可使用一张手牌，最多持有五张。停在晴湾港或补给站时可以选购一张卡。</p>
    ${Object.entries(cards).map(([key,[name,text]])=>`<p class="rule-card"><b>${itemArt(key)}${name}</b> ${text}</p>`).join('')}
  </div>`)
}

function ask(title, description, action, id = '') {
  modal(title, `<p>${esc(description)}</p><div class="row"><button class="soft" data-act="close">取消</button><button class="big blue" data-act="${action}" data-id="${id}">确认</button></div>`)
}

function showCard(id) {
  const s=client.state
  const card=s.catalog?.[id]??{description:cards[id][1],target:'none',options:[],available:s.activeId===client.me&&s.step==='roll'&&!s.usedCard}
  const targets=card.available&&card.target!=='none'
  const options=card.options.map((o,i)=>{
    const player=card.target==='player' && s.players.find(q=>q.id===o.value)
    const tile=card.target==='dice'?s.board[(self().pos+o.value)%28]:card.target==='tile'?s.board[o.value]:null
    const info=tile?.size==='large'?'大地产':tile?.size==='small'?'小地产':''
    return `<button data-act="pickTarget" data-id="${i}">${player?avatar(player.avatar):''}<b>${esc(o.label)}</b>
        ${info?`<small>${info} · ${tile.ownerId?'租 '+tile.rent:tile.price}</small>`:''}</button>`
  }).join('')
  modal(cards[id][0], `<div class="card-detail">${itemArt(id)}<p>${esc(card.description)}</p></div>
    ${targets?`<div class="targets">${options}</div>`:''}
    <button class="big gold" data-act="card" data-id="${id}" ${card.available&&!targets?'':'disabled'}>${!card.available?esc(card.reason||'请在掷骰前使用'):targets?'请选择目标':'使用卡片'}</button>`,'card')
}

function plans(mode) {
  const s=client.state,t=s.board[self().pos]
  const buy=mode==='buy'
  modal(buy?'选择经营项目':'改建大地产', `<div class="plan-intro">${itemArt('large')}<div>${esc(t.name)} · ${coin} ${number(buy?s.buyCost:t.rebuild)}
    <small>${buy?'购买后立即建成一级项目':'保留当前 '+t.level+' 级建筑等级'}</small></div></div>
    ${t.plans.filter(p=>p.id!==t.building).map(p=>`<button data-act="project" data-id="${mode}/${p.id}" class="plan">
      ${icon(({hotel:'home',market:'bonus',yard:'slow'})[p.id])}<span>${esc(p.name)}　租金 ${number(p.rents[Math.max(0,t.level-1)])}
      <small>${esc(p.description)}</small></span>${icon('next')}</button>`).join('')}`,'plans')
}

function shop() {
  const full=self().cards.length>=5
  const choices=Object.values(client.state.catalog).map(c=>`<button class="plan" data-act="purchase" data-id="${c.id}" ${full||self().money<c.price?'disabled':''}>
    ${itemArt(c.id)}<span>${esc(c.name)}<small>${esc(c.description)}</small></span><strong>${coin} ${c.price}</strong></button>`).join('')
  modal('补给商店',`<p>${full?'手牌已满，最多持有 5 张':'本次可选购 1 张'}　${coin} ${number(self().money)}</p>${choices}`,'shop')
}

function joinDialog(code='') {
  modal('加入房间',`<form data-form="join"><label>输入 6 位房间号
    <input class="code-field" name="code" maxlength="6" inputmode="numeric" autocomplete="off" pattern="[0-9]{6}" placeholder="000000" value="${esc(code)}" required>
    </label><button class="big blue">加入房间</button></form>`)
}

async function copyCode(code) {
  if (localDesktop()) return modal('本机服务', '<p>'+localHint+'</p>')
  try {
    await navigator.clipboard.writeText(code)
    notify('房间号已复制')
  } catch {
    modal('邀请好友', `<p>让好友连接同一服务器，输入下方房间号。</p><input class="code-field" readonly value="${code}">`)
    dialog.querySelector('input').select()
  }
}

async function perform(task) {
  if (working) return
  working = true
  document.body.setAttribute('aria-busy','true')
  dialog.querySelector('.error')?.remove()
  try { await task() }
  catch (err) {
    if (dialog.open) {
      const el = document.createElement('p')
      el.className = 'error'
      el.textContent = err.message
      dialog.append(el)
      el.scrollIntoView({block:'nearest'})
    } else notify(err.message)
  } finally {
    working = false
    document.body.removeAttribute('aria-busy')
  }
}

async function clicked(act, id) {
  const state = client.state
  if (!client.base && ['create','quick','join'].includes(act)) return showSettings()
  switch (act) {
    case 'close': return dialog.close()
    case 'settings': return showSettings()
    case 'default': dialog.querySelector('[name=server]').value = defaultServer; return
    case 'forget': return client.reset()
    case 'music':
      sound.toggleMusic()
      app.querySelector('[data-act=music]').outerHTML=musicButton()
      if(dialog.open)dialog.querySelector('[data-act=music] b').innerHTML=sound.musicEnabled?'开启 '+icon('music'):'关闭 '+icon('silent')
      return
    case 'sound':
      sound.toggleSound()
      if (dialog.open) {
        dialog.querySelector('[data-act=sound] b').innerHTML = sound.enabled ? '开启 '+icon('speaker') : '关闭 '+icon('mute')
      } else render(state, state)
      return
    case 'rules': return showRules()
    case 'profile': return showProfile()
    case 'pick':
      selected = Number(id)
      dialog.querySelectorAll('.choices button').forEach((el,i)=>el.classList.toggle('selected',i===selected))
      return
    case 'join': return joinDialog()
    case 'create': return client.enter('create',profile)
    case 'quick':
      await client.enter('create', profile)
      await client.act('rounds',{maxRounds:10})
      await client.act('addBot')
      await client.act('addBot')
      return client.act('start')
    case 'copy': return copyCode(state.code)
    case 'leave':
      if (state.phase==='finished') return client.act('leave')
      return ask('退出房间？',state.phase==='playing'?'退出后将由机器人永久接管本局。':'退出后可以通过房间号重新加入。','confirmLeave')
    case 'confirmLeave': return client.act('leave')
    case 'rounds': return client.act('rounds',{maxRounds:Number(id)})
    case 'kick': return ask('移除玩家？','将 '+state.players.find(p=>p.id===id).name+' 移出当前房间。','remove',id)
    case 'remove':
      await client.act('kick',{playerId:id})
      return dialog.close()
    case 'team': {
      const p = state.players.find(p=>p.id===id)
      return modal('选择队伍',`<p>${esc(p.name)} · 同队免租，共同结算</p><div class="choices teams">${colors.map((color,i)=>`<button data-act="pickTeam" class="${p.team===i+1?'selected':''}" data-id="${p.id}/${i+1}">${team(i+1)}</button>`).join('')}</div>`)
    }
    case 'pickTeam': {
      const [playerId,n] = id.split('/')
      await client.act('team',{team:Number(n),playerId})
      return dialog.close()
    }
    case 'ready': return client.act('ready',{ready:!self().ready})
    case 'tile': return modal(state.board[id].name,tileInfo(state,id))
    case 'scores': return modal('队伍总资产',scoreTable(state))
    case 'player': return modal(state.players.find(p=>p.id===id).name,playerInfo(state,id))
    case 'log':
      return modal('航海日志', `<div class="history">${[...state.logs].reverse().map(l=>`<p>${esc(l)}</p>`).join('')}</div>`)
    case 'inspectCard': return showCard(id)
    case 'pickTarget': {
      dialog.querySelectorAll('.targets button').forEach((el,i)=>el.classList.toggle('selected',i===Number(id)))
      const use=dialog.querySelector('[data-act=card]')
      use.dataset.target=id
      use.disabled=false
      use.textContent='使用卡片'
      return
    }
    case 'card': {
      const index=dialog.querySelector('[data-act=card]').dataset.target
      const target=state.catalog?.[id]?.options[index]?.value
      await client.act('card', {card:id,target})
      return dialog.close()
    }
    case 'buy':
      if(state.board[self().pos].size==='large')return plans('buy')
      return client.act('buy')
    case 'rebuild':return plans('rebuild')
    case 'project': {
      const [action,building]=id.split('/')
      await client.act(action,{building})
      return dialog.close()
    }
    case 'shop': return shop()
    case 'purchase':
      await client.act('shop',{card:id})
      return dialog.close()
    default: return client.act(act)
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-act]')
  if (!button || button.disabled) return
  const {act, id} = button.dataset
  if (act!=='sound') sound.play()
  perform(()=>clicked(act, id))
})
dialog.addEventListener('input',event=>{
  if(event.target.type!=='range')return
  sound.setMusicVolume(event.target.value)
  dialog.querySelector('output').textContent=sound.musicVolume+'%'
})
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return
  const r = dialog.getBoundingClientRect()
  if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close()
})
dialog.addEventListener('submit', event => {
  event.preventDefault()
  const form = event.target
  const data = new FormData(form)
  perform(async () => {
    if (form.dataset.form === 'profile') {
      if (client.state) {
        await client.act('avatar',{avatar:selected})
      } else {
        const name = data.get('name').trim()
        if (!name || /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) throw Error('请输入有效昵称')
        profile = {name,avatar:selected}
        write('profile',profile)
        render(null)
      }
    } else if (form.dataset.form === 'join') {
      await client.enter('join',{code:data.get('code').trim(),...profile})
    } else {
      const base = validateServer(data.get('server'))
      await checkServer(base)
      client.base = base
      write('server',base===defaultServer?'':base)
      serverStatus()
      notify('已连接服务器')
    }
    dialog.close()
  })
})

render(null)
perform(async () => {
  const saved = client.saved()
  if (saved) {
    try { await client.enter('state',saved) }
    catch (err) {
      if ([401,404].includes(err.status)) client.reset()
      else notify('未能恢复房间，请在网络恢复后刷新')
    }
  } else if (!client.base) showSettings()
  else {
    const code = new URLSearchParams(location.search).get('room')
    if (/^\d{6}$/.test(code)) joinDialog(code)
  }
})
