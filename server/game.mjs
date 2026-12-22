import { randomInt } from 'node:crypto';
import { buildings, estateSnapshot, freshBoard, landOptions, refreshRents } from './estates.mjs';
import { cardOffer, cards, catalog, handLimit, randomCard, startingHand } from './cards.mjs';
import { decide } from './strategy.mjs';

export class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function check(condition, message, status) {
  if (!condition) throw new GameError(message, status);
}

const botNames = ['小帆', '芒果', '浪花', '栗子', '冰沙', '棉糖'];
const stepMs = 30_000;

function freshPlayer() {
  return { money: 12000, pos: 0, out: false, cards: [], shield: false, anchored: false };
}

function clearGame() {
  return {
    phase: 'lobby', board: freshBoard(), round: 0, turn: 0, activeId: null, step: null,
    deadline: 0, dice: null, diceFaces: [], playedCard: null, playedTarget: null, lastMove: null, settled: false,
    logs: [], winnerTeams: [],
  };
}

export function createGame(code) {
  return {
    code, map: '晴湾群岛', maxRounds: 20, players: [], hostId: null, ...clearGame(),
  };
}

function log(game, text) {
  game.logs.push(text);
  if (game.logs.length > 40) game.logs.shift();
}

function player(game, id) {
  return game.players.find(p => p.id === id);
}

function checkAvatar(avatar) {
  check(Number.isInteger(avatar) && avatar >= 0 && avatar < 6, '请选择有效角色');
}

export function addPlayer(game, id, { name, avatar }, bot = false) {
  check(game.phase === 'lobby', '本局已经开始', 409);
  check(game.players.length < 6, '房间已满', 409);
  checkAvatar(avatar);
  const slots = [0, 1, 2, 3, 4, 5];
  const available = n => !game.players.some(p => p.avatar === n);
  if (!available(avatar)) avatar = slots.find(available);
  if (bot) name = botNames[avatar];
  check(typeof name === 'string' && name.trim() && [...name.trim()].length <= 10 &&
    !/[\p{Cc}\u202A-\u202E\u2066-\u2069<>]/u.test(name), '昵称需为 1–10 个有效字符');
  const preferred = name.trim();
  name = preferred;
  for (let suffix = 2; game.players.some(p => p.name === name); suffix++) {
    name = [...preferred].slice(0, 9).join('') + suffix;
  }
  const team = slots.map(n => n + 1).find(n => !game.players.some(p => p.team === n));
  if (!game.hostId) game.hostId = id;
  game.players.push({
    id, name: name.trim(), avatar, team, bot, ready: bot || game.hostId === id, online: true, ...freshPlayer(),
  });
}

// A disconnected seat is recoverable. Only an explicit leave permanently turns it into a bot.
export function updateHost(game) {
  const host = player(game, game.hostId);
  if (host && !host.bot && host.online) return;
  const people = game.players.filter(p => !p.bot);
  const next = people.find(p => p.online) ?? people[0];
  game.hostId = next?.id ?? null;
  if (next) next.ready = true;
}

export function leave(game, id) {
  const p = player(game, id);
  if (game.phase === 'lobby') {
    game.players = game.players.filter(other => other !== p);
  } else {
    p.bot = p.online = p.ready = true;
    if (game.phase === 'playing') log(game, `${p.name} 离开，机器人接手`);
  }
  updateHost(game);
}

function assets(game, p) {
  return game.board.reduce((total, tile) => {
    if (tile.ownerId !== p.id) return total;
    return total + tile.price + tile.upgrade * (tile.level - 1);
  }, p.money);
}

function scores(game) {
  const teams = new Map();
  const active = new Set();
  for (const p of game.players) {
    teams.set(p.team, (teams.get(p.team) || 0) + assets(game, p));
    if (!p.out) active.add(p.team);
  }
  // A player who paid exactly their remaining cash is still in the game.
  return [...teams].map(([team, assets]) => ({ team, assets })).sort((a, b) =>
    b.assets - a.assets || Number(active.has(b.team)) - Number(active.has(a.team)) || a.team - b.team);
}

export function snapshot(game, viewerId, version, now) {
  return {
    ...game, version, now, scores: scores(game), usedCard: !!game.playedCard,
    ...estateSnapshot(game, player(game, game.activeId)), catalog: catalog(game, player(game, viewerId)),
    logs: [...game.logs],
    players: game.players.map(p => ({
      ...p, assets: assets(game, p), cards: p.id === viewerId ? [...p.cards] : [], cardCount: p.cards.length,
    })),
  };
}

function finish(game) {
  const ranking = scores(game).filter(s => game.players.some(p => !p.out && p.team === s.team));
  game.winnerTeams = ranking.filter(s => s.assets === ranking[0].assets).map(s => s.team);
  game.phase = 'finished';
  game.activeId = game.step = null;
  game.deadline = 0;
  log(game, `对局结束，第 ${game.winnerTeams.join('、')} 队获胜`);
}

function nextTurn(game, now) {
  let i = game.players.findIndex(p => p.id === game.activeId);
  do {
    i = (i + 1) % game.players.length;
    if (i === 0) {
      if (game.maxRounds > 0 && game.round >= game.maxRounds) return finish(game);
      game.round++;
      for (const t of game.board) {
        if (t.building !== 'market') continue;
        const owner = player(game, t.ownerId);
        owner.money += 200 * t.level;
        log(game, `${owner.name} 的${t.name}集市分红 ${200 * t.level}`);
      }
    }
  } while (game.players[i].out);
  game.activeId = game.players[i].id;
  game.turn++;
  game.step = 'roll';
  game.dice = game.playedCard = game.playedTarget = null;
  game.settled = false;
  game.diceFaces = [];
  game.deadline = now + stepMs;
}

export function lobbyAction(game, id, action, now, newId) {
  const p = player(game, id);
  const host = game.hostId === id;
  if (action.type === 'rematch') {
    check(host && game.phase === 'finished', '结算后仅房主可重开', 403);
    Object.assign(game, clearGame());
    for (const other of game.players) {
      Object.assign(other, freshPlayer(), { ready: other.bot || other.id === game.hostId });
    }
    return;
  }
  check(game.phase === 'lobby', '请在房间大厅操作', 409);
  switch (action.type) {
    case 'avatar':
      checkAvatar(action.avatar);
      check(!game.players.some(q => q !== p && q.avatar === action.avatar), '角色已被占用', 409);
      p.avatar = action.avatar;
      return;
    case 'team': {
      const target = action.playerId === undefined ? p : player(game, action.playerId);
      check(target, '未找到玩家');
      check(host || p === target, '只能修改自己的队伍', 403);
      check(Number.isInteger(action.team) && action.team >= 1 && action.team <= 6, '队号应为 1–6');
      target.team = action.team;
      return;
    }
    case 'ready':
      check(!host && typeof action.ready === 'boolean', '无法修改准备状态');
      p.ready = action.ready;
      return;
  }
  check(host, '仅房主可以操作', 403);
  switch (action.type) {
    case 'rounds':
      check([10, 20, 30, 0].includes(action.maxRounds), '请选择 10、20、30 轮或无限模式');
      game.maxRounds = action.maxRounds;
      break;
    case 'addBot':
      addPlayer(game, newId(), { avatar: 0 }, true);
      break;
    case 'kick':
      check(action.playerId !== id && player(game, action.playerId), '无法移除该玩家');
      leave(game, action.playerId);
      break;
    case 'start':
      check(game.players.length >= 2, '至少需要两名玩家，可添加机器人');
      check(new Set(game.players.map(q => q.team)).size > 1, '至少需要两支队伍');
      check(game.players.every(q => q.online && q.ready), '请等待所有玩家上线并准备');
      game.phase = 'playing';
      for (const q of game.players) q.cards = [...startingHand];
      log(game, game.maxRounds === 0 ? '无限模式开航，最后一支未破产的队伍获胜' : `晴湾群岛开航，共 ${game.maxRounds} 轮`);
      nextTurn(game, now);
      break;
    default:
      throw new GameError('未知操作');
  }
}

function useCard(game, p, { card, target }, rng) {
  check(typeof card === 'string' && Object.hasOwn(cards, card), '无效卡片');
  const offer = cardOffer(game, p, card);
  check(offer.available, offer.reason);
  const selected = offer.options.find(o => o.value === target);
  check(offer.target === 'none' ? target == null : selected, '无效的卡片目标');
  p.cards.splice(p.cards.indexOf(card), 1);
  game.playedCard = card;
  game.playedTarget = target ?? null;
  const opponent = offer.target === 'player' && player(game, target);
  log(game, `${p.name} 使用${offer.name}${selected ? ' · ' + selected.label : ''}`);
  switch (card) {
    case 'shield': p.shield = true; break;
    case 'bonus': p.money += 1500; log(game, `${p.name} 获得补给 1500`); break;
    case 'barrier': game.board[target].barrierTeam = p.team; break;
    case 'upgrade':
    case 'storm': {
      const t = game.board[target];
      t.level += card === 'upgrade' ? 1 : -1;
      refreshRents(game);
      log(game, `${t.name} ${card === 'upgrade' ? '升' : '降'}至 ${t.level} 级`);
      break;
    }
    case 'toll': {
      const amount = Math.min(800, opponent.money);
      opponent.money -= amount;
      p.money += amount;
      log(game, `${p.name} 向 ${opponent.name} 收取 ${amount}`);
      break;
    }
    case 'anchor': opponent.anchored = true; break;
    case 'clean':
      p.anchored = false;
      for (const t of game.board) if (t.barrierTeam !== p.team) t.barrierTeam = null;
      break;
    case 'trade': [opponent.pos, p.pos] = [p.pos, opponent.pos]; break;
    case 'draw': draw(game, p, rng, 2); break;
    // Movement and discounts are evaluated at roll or purchase time.
  }
}

function draw(game, p, rng, count = 1) {
  const n = Math.min(count, handLimit - p.cards.length);
  if (n <= 0) return log(game, `${p.name} 手牌已满`);
  for (let i = 0; i < n; i++) p.cards.push(randomCard(rng));
  log(game, `${p.name} 获得 ${n} 张卡片`);
}

function pay(game, p, amount, reason, owner) {
  const actual = Math.min(amount, p.money);
  p.money -= actual;
  if (owner) owner.money += actual;
  log(game, `${p.name} ${reason} ${actual}`);
  if (actual === amount) return;
  p.out = true;
  p.cards = [];
  p.shield = p.anchored = false;
  const lastMember = !game.players.some(other => !other.out && other.team === p.team);
  for (const tile of game.board) {
    if (tile.ownerId === p.id) Object.assign(tile, { ownerId: null, level: 0, building: null });
    if (lastMember && tile.barrierTeam === p.team) tile.barrierTeam = null;
  }
  refreshRents(game);
  log(game, `${p.name} 破产，名下地产重新开放`);
  if (new Set(game.players.filter(q => !q.out).map(q => q.team)).size === 1) finish(game);
}

function chance(game, p, rng) {
  switch (rng(9)) {
    case 0:
      p.money += 1200;
      return log(game, `${p.name} 赶上海鲜节，收入 1200`);
    case 1:
      return pay(game, p, 800, '维修船舶，支出');
    case 2:
      return draw(game, p, rng);
    case 3:
      p.money += 600;
      return log(game, `${p.name} 出海丰收，收入 600`);
    case 4:
      return pay(game, p, 400, '缴纳停泊费');
    case 5:
      p.shield = true;
      return log(game, `${p.name} 加入护航船队，获得护盾`);
    case 6:
      return draw(game, p, rng, 2);
    case 7: {
      const stalls = game.board.filter(t => t.ownerId === p.id).length;
      const profit = 300 + stalls * 100;
      p.money += profit;
      return log(game, `${p.name} 举办夜市，${stalls} 处地产共收入 ${profit}`);
    }
    case 8:
      for (const t of game.board) t.barrierTeam = null;
      return log(game, '涨潮冲走航道上所有浮标');
  }
}

function visitLand(game, p, tile) {
  const owner = player(game, tile.ownerId);
  const { buyCost, upgradeCost } = landOptions(game, p);
  if (!owner) {
    if (p.money >= buyCost) game.step = 'buy';
    else log(game, '现金不足，无法买入');
  } else if (owner.team === p.team) {
    if (tile.level < 3 && p.money >= upgradeCost) game.step = 'upgrade';
    else log(game, '己方地产免租');
  } else if (p.shield) {
    p.shield = false;
    log(game, `${p.name} 消耗护盾，免付 ${tile.rent} 租金`);
  } else {
    pay(game, p, tile.rent, `向 ${owner.name} 支付租金`, owner);
  }
}

function roll(game, p, rng) {
  const fixed = p.anchored || game.playedCard === 'slow' ? 1 :
    game.playedCard === 'pilot' ? game.playedTarget : null;
  p.anchored = false;
  const faces = [fixed ?? rng(6) + 1];
  if (game.playedCard === 'boost') faces.push(rng(6) + 1);
  game.diceFaces = faces;
  game.dice = faces.reduce((a, b) => a + b);
  const from = p.pos;
  let steps = 0;
  while (steps < game.dice) {
    steps++;
    p.pos = (p.pos + 1) % game.board.length;
    const crossed = game.board[p.pos];
    if (crossed.barrierTeam && crossed.barrierTeam !== p.team) {
      log(game, `${p.name} 被第 ${crossed.barrierTeam} 队的浮标拦停`);
      crossed.barrierTeam = null;
      break;
    }
  }
  game.lastMove = { turn: game.turn, playerId: p.id, from, steps, to: p.pos };
  game.step = 'end';
  const tile = game.board[p.pos];
  log(game, `${p.name} 掷出 ${game.dice} 点，抵达${tile.name}`);
  if (p.pos < from) {
    p.money += 2000;
    log(game, `${p.name} 经过晴湾港，收入 2000`);
    const extras = game.board.reduce((n, t) =>
      n + (t.building === 'yard' && t.ownerId === p.id ? t.level : 0), 0);
    if (extras) log(game, `快艇船厂补给，可额外抽 ${extras} 张卡`);
    draw(game, p, rng, 1 + extras);
  }
  switch (tile.type) {
    case 'land':
      return visitLand(game, p, tile);
    case 'shop':
      return draw(game, p, rng);
    case 'chance':
      return chance(game, p, rng);
    case 'bank':
      p.money += 1500;
      return log(game, `${p.name} 获得银行分红 1500`);
    case 'park':
      p.shield = true;
      return log(game, `${p.name} 获得护盾`);
  }
}

function tradeAtLanding(game, p, { type, building, card }) {
  const tile = game.board[p.pos];
  const { buyCost, upgradeCost, canRebuild, shopOpen } = landOptions(game, p);
  const validPlan = typeof building === 'string' && Object.hasOwn(buildings, building);
  if (type === 'shop') {
    check(shopOpen, '当前不能购买卡片');
    check(typeof card === 'string' && Object.hasOwn(cards, card), '无效卡片');
    check(p.cards.length < handLimit, '手牌已满');
    const { price } = cards[card];
    check(p.money >= price, '现金不足');
    p.money -= price;
    p.cards.push(card);
    // Other players see only the price, not the private hand.
    log(game, `${p.name} 花费 ${price} 购买一张卡片`);
  } else if (type === 'rebuild') {
    check(canRebuild, '当前不能改建');
    check(validPlan && building !== tile.building, '请选择其他建筑');
    p.money -= tile.rebuild;
    tile.building = building;
    refreshRents(game);
    log(game, `${p.name} 花费 ${tile.rebuild}，将${tile.name}改建为${buildings[building].name}`);
  } else {
    check(type === game.step && !game.settled, '当前不能这样操作', 409);
    const buying = type === 'buy';
    const cost = buying ? buyCost : upgradeCost;
    check(p.money >= cost, '现金不足');
    if (buying && tile.size === 'large') {
      check(building === undefined || validPlan, '无效的大地产项目');
      tile.building = building ?? 'hotel';
    } else {
      check(building === undefined, '请单独选择改建');
    }
    p.money -= cost;
    if (buying) tile.ownerId = p.id;
    tile.level++;
    refreshRents(game);
    const project = tile.building ? buildings[tile.building].name : '';
    log(game, `${p.name} 花费 ${cost} ${buying ? '买下' : '升级'}${tile.name}${project}（${tile.level} 级）`);
    if (buying && tile.bonus) log(game, `${tile.district}连锁，街区租金加成 ${tile.bonus}%`);
  }
  game.step = 'end';
  game.settled = true;
}

export function turnAction(game, id, action, now, rng = randomInt) {
  check(game.phase === 'playing' && game.activeId === id, '还没轮到你', 409);
  check(action.turn === game.turn, '回合已变化，请重试', 409);
  const { type } = action;
  const p = player(game, id);
  if (type === 'end') {
    check(game.step !== 'roll', '请先掷骰');
    return nextTurn(game, now);
  }
  if (type === 'card' || type === 'roll') {
    check(game.step === 'roll', '当前不能这样操作', 409);
    if (type === 'card') useCard(game, p, action, rng);
    else roll(game, p, rng);
  } else if (['buy', 'upgrade', 'shop', 'rebuild'].includes(type)) {
    tradeAtLanding(game, p, action);
  } else {
    throw new GameError('未知操作');
  }
  if (game.phase === 'playing') game.deadline = now + stepMs;
}

// Bots use the same validated actions as humans. Reserve cash for rent.
export function autoStep(game, now, rng = randomInt) {
  const p = player(game, game.activeId);
  turnAction(game, p.id, { turn: game.turn, ...decide(game, p) }, now, rng);
}
