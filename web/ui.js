import * as sound from './audio.js'

const paths = {
  music: '<path d="M9 17V6l12-3v11M9 10l12-3"/><ellipse cx="5.7" cy="18" rx="3.3" ry="2.6" fill="currentColor"/><ellipse cx="17.7" cy="15" rx="3.3" ry="2.6" fill="currentColor"/>',
  silent: '<path d="m4 3 17 18M9 17V8m4-3 8-2v9M15 8l6-1"/><ellipse cx="5.7" cy="18" rx="3.3" ry="2.6"/>',
  rotate: '<path d="M4 7a9 9 0 1 1-1 7M4 2v6h6"/>',
  edit: '<path d="m15 5 4 4M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  enter: '<path d="M10 5h8q3 0 3 3v8q0 3-3 3h-8M3 12h12m-5-5 5 5-5 5"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 5 2.2c-1.5 1-2 1.2-2 2.3M12 17h.01"/>',
  speaker: '<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 9q3 3 0 6M19 5q6 7 0 14"/>',
  mute: '<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path d="m16 10 5 5m0-5-5 5"/>',
  gear: '<path fill="currentColor" fill-rule="evenodd" stroke-width="1.2" d="M10 2h4l.7 2.4 2.2.9 2.2-1.1 2.1 3.6-1.8 1.9v4.6l1.8 1.9-2.1 3.6-2.2-1.1-2.2.9L14 22h-4l-.7-2.4-2.2-.9-2.2 1.1-2.1-3.6 1.8-1.9V9.7L2.8 7.8l2.1-3.6 2.2 1.1 2.2-.9ZM16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z"/>',
  users: '<circle cx="9" cy="7.5" r="4"/><path d="M2 20v-1.5C2 11.5 16 11.5 16 18.5V20zM16 4a4 4 0 0 1 0 7.5M19 14a5 5 0 0 1 3 5v1h-2"/>',
  home: '<path d="M2 11 12 3l10 8M5 10v10h14V10M12 11v6m-3-3h6"/>',
  bot: '<rect x="3" y="7" width="18" height="13" rx="5"/><path d="M12 7V3m-1 0h2M8 13v2m8-2v2M1 12v3m22-3v3"/>',
  crown: '<path d="m2 6 5 4 5-7 5 7 5-4-3 12H5ZM6 21h12"/>',
  signal: '<path stroke-width="3.5" d="M4 18v1m5-6v6m5-11v11m5-16v16"/>',
  copy: '<rect x="9" y="8" width="12" height="14" rx="3"/><path d="M5 16Q3 16 3 13V5q0-3 3-3h8q2 0 2 2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6l3 1"/>',
  log: '<path d="M5 3h13a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5Q4 3 5 3ZM9 8h6m-6 4h6m-6 4h4"/>',
  shield: '<path d="m12 2 9 4c0 10-4 13-9 16C7 19 3 16 3 6ZM8 12l3 3 5-6"/>',
  boost: '<path d="M14 2 4 14h7l-1 8L20 10h-7Z"/>',
  slow: '<circle cx="12" cy="5" r="3"/><path d="M12 8v13M8 12h8M3 15q9 13 18 0M3 18v-3h3m15 3v-3h-3"/>',
  bonus: '<rect x="4" y="9" width="16" height="12" rx="2"/><path d="M12 9v12M3 13h18M12 9C0 9 6-5 12 9c12 0 6-14 0 0"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="3.5" d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
  flag: '<path d="M5 21V3c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>',
  bank: '<path d="M2 9 12 3l10 6ZM6 12v5m6-5v5m6-5v5M3 20h18"/>',
  park: '<path d="M12 22v-6M12 2Q6 2 6 8c-6 3-3 12 6 9 9 3 12-6 6-9q0-6-6-6Z"/>',
  pin: '<path d="M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  card: '<rect x="8" y="4" width="13" height="17" rx="3"/><path d="M4 16 2 6q0-3 3-3m8 10h3m-1.5-1.5v3"/>'
}
export const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
export const colors = ['#1985ef', '#f36454', '#16ad88', '#a26bf0', '#f5a31d', '#f05c9b']
export const characters = ['海鸥', '橘猫', '海獭', '柴犬', '企鹅', '兔子']
export const avatar = n => `<img class="avatar" draggable="false" src="./assets/avatar-${n}.png" alt="${characters[n]}">`
export const number = n => n.toLocaleString('en-US')
export const esc = val => String(val).replace(/[&<>"']/g, c => ('&#' + c.charCodeAt(0) + ';'))
export const circle = (act, symbol, label) => `<button class="circle" data-act="${act}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`
export const musicButton = () => circle('music',sound.musicEnabled?'music':'silent',sound.musicEnabled?'关闭背景音乐':'开启背景音乐')
export const tools = () => `<nav class="tools">${musicButton()}${circle('rules','help','玩法说明')}${circle('settings','gear','设置')}</nav>`
export const team = n => `<b class="team" style="--team:${colors[n-1]}">${n} 队</b>`
export const coin = '<i class="coin" aria-hidden="true">★</i>'
export const cards = {
  shield: ['护航卡', '抵消一次租金', '#2e9fe8'],
  boost: ['快艇卡', '本次掷两枚骰子', '#f1664c'],
  slow: ['靠岸卡', '本次只前进 1 格', '#9a76e9'],
  bonus: ['补给卡', '立刻获得 1,500 现金', '#f5ae10'],
  pilot: ['领航卡', '自选 1 至 6 点', '#ef5b51'],
  barrier: ['浮标卡', '在前方放置浮标拦停对手', '#ed8c25'],
  upgrade: ['工程卡', '免费升级己方地产', '#2691df'],
  storm: ['风暴卡', '降低对手的建筑等级', '#9166da'],
  toll: ['征费卡', '向对手收取至多 800 现金', '#308adc'],
  anchor: ['抛锚卡', '限制一名对手下次只走一格', '#a061b5'],
  clean: ['清障卡', '解除抛锚和所有敌方浮标', '#12b793'],
  trade: ['换位卡', '与一名对手互换位置', '#30b96b'],
  draw: ['渔获卡', '立刻抽两张卡', '#e99729'],
  coupon: ['地契卡', '本回合购地或升级半价', '#10aa89']
}

export function itemArt(key) {
  const i=[...Object.keys(cards),'small','large'].indexOf(key)
  return `<i aria-hidden="true" class="art" style="background-position:${i%4*100/3}% ${Math.floor(i/4)*100/3}%"></i>`
}

export function home(profile) {
  return `<header class="home-bar">
    <button class="profile" data-act="profile" aria-label="更换角色和昵称">
      <span>${avatar(profile.avatar)}</span><strong>${esc(profile.name)}</strong>${icon('edit')}
    </button>${tools()}
  </header>
  <div class="glints" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
  <section class="menu">
    <h1><img src="./assets/logo.webp" alt="潮汐大亨" draggable="false"></h1>
    <div class="routes">
      <button class="big gold" data-act="create">${icon('home')}创建房间${icon('next')}</button>
      <button class="big blue" data-act="join">${icon('users')}加入房间${icon('next')}</button>
      <button class="quick" data-act="quick">${icon('bot')}人机速玩</button>
    </div>
  </section>
  <button id="connection" data-act="settings" title="服务器设置">${icon('signal')}连接中</button>`
}

export function lobby(s, me) {
  const host = me === s.hostId
  const self = s.players.find(p => p.id === me)
  const teams = new Set(s.players.map(p => p.team)).size
  const ready = teams >= 2 && s.players.every(p => p.ready && p.online)
  const hint = teams < 2 ? (s.players.length === 1 ? '邀请好友或添加机器人' : '请选择至少两支队伍') : '等待玩家准备'
  const seats = Array.from({length:6}, (_, i) => {
    const p = s.players[i]
    if (!p) return `<button class="seat vacant" data-act="${host ? 'addBot' : 'copy'}">${icon('plus')}${host?'添加机器人':'邀请好友'}</button>`
    const mine = p.id === me
    return `<article class="seat" style="--team:${colors[p.team-1]}">
      <div class="seat-label">${p.id===s.hostId ? icon('crown')+'房主' : p.bot ? icon('bot')+'机器人' : !p.online ? '离线' : p.ready ? icon('check')+'已准备' : '未准备'}</div>
      ${host && !mine ? `<button class="kick" data-act="kick" data-id="${p.id}" title="移除玩家">${icon('close')}</button>` : ''}
      <button class="face" data-act="profile" ${mine?'aria-label="更换角色"':'disabled'}>${avatar(p.avatar)}${mine ? icon('edit') : ''}</button>
      <strong title="${esc(p.name)}">${esc(p.name)}${mine ? '（我）':''}</strong>
      <button class="team-select" data-act="team" data-id="${p.id}" ${host||mine?'':'disabled'}>${team(p.team)}${host||mine?icon('down'):''}</button>
    </article>`
  }).join('')
  return `<div class="lobby-wrap">
    <header class="room-bar"><div>${circle('leave','back','退出房间')}<h1>联机房间</h1></div>${tools()}</header>
    <div class="room">
      <section class="seating">
        <div class="seat-info"><b>${icon('users')} 玩家 ${s.players.length}/6</b>
        <button data-act="copy">房间号 <strong>${s.code}</strong> ${icon('copy')}</button></div>
        <div class="seats">${seats}</div>
      </section>
      <aside class="room-settings">
        <div class="map-cover"><b>${icon('pin')}${esc(s.map)}</b></div>
        <div class="rounds">
          <strong>对局轮数${s.maxRounds===0?'<small>最后一队获胜</small>':''}</strong>
          <div>${[10,20,30,0].map(n=>`<button class="${s.maxRounds===n?'selected':''}" aria-pressed="${s.maxRounds===n}" data-act="rounds" data-id="${n}" ${host?'':'disabled'}>${n===0?'无限':n+' 轮'}</button>`).join('')}</div>
        </div>
        <p class="room-notes">起始资金 <b>${coin} 12,000</b></p>
        <p class="room-notes">队伍数量 <b>${teams} / 6</b></p>
        <div class="room-go">
        <p>${host ? ready ? '全员已准备' : hint : '准备后等待房主开局'}</p>
        ${host?`<button class="big gold" data-act="start" ${ready?'':'disabled'}>开始游戏</button>`:
          `<button class="big ${self.ready?'blue':'gold'}" data-act="ready">${self.ready?'取消准备':'准备'}</button>`}
        </div>
      </aside>
    </div>
  </div>`
}

export function podium(s, me) {
  const won = s.winnerTeams.includes(s.players.find(p=>p.id===me).team)
  return `<section class="podium panel">
    <h1>${icon('crown')} ${won?'赢得胜利！':'对局结束'}</h1>
    <p>${esc(s.map)} · 第 ${s.round} 轮 · ${s.maxRounds===0?'无限模式':'团队总资产'}</p>
    ${s.scores.map(({team:n,assets},i) => `<div class="score"><b>${s.winnerTeams.includes(n)?icon('crown'):i+1}</b>${team(n)}<div>
    ${s.players.filter(p=>p.team===n).map(p=>`<span title="${esc(p.name)}">${avatar(p.avatar)}</span>`).join('')}</div><strong>${coin} ${number(assets)}</strong></div>`).join('')}
    <footer><button class="soft" data-act="leave">退出房间</button>
    ${s.hostId===me?'<button class="big gold" data-act="rematch">再来一局</button>':'等待房主重开'}</footer>
  </section>`
}
