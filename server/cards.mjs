export const handLimit = 5;
export const startingHand = ['shield', 'boost', 'pilot', 'barrier'];

function card(name, description, price, target = 'none') {
  return { name, description, price, target };
}

// The public balance identifies a price tier, never a unique purchase.
export const cards = {
  shield: card('护航卡', '抵消下一笔租金，护盾不能叠加。', 900),
  boost: card('快艇卡', '本回合掷两枚骰子，按总点数前进。', 650),
  slow: card('靠岸卡', '本回合只前进 1 格。', 350),
  bonus: card('补给卡', '立即领取 1,500 现金。', 1100),
  pilot: card('领航卡', '指定本次骰子点数，仍会被敌方浮标拦停。', 900, 'dice'),
  barrier: card('浮标卡', '在前方 1 至 6 格放一枚浮标。下一位途经的对手停在此处，浮标随即消失。', 650, 'tile'),
  upgrade: card('工程卡', '选择己方一处地产，免费升 1 级。', 1100, 'tile'),
  storm: card('风暴卡', '选择对方一处二级以上地产，降低 1 级。', 900, 'tile'),
  toll: card('征费卡', '从一名对手收取至多 800 现金。', 650, 'player'),
  anchor: card('抛锚卡', '令对手下回合只能前进一步。', 650, 'player'),
  clean: card('清障卡', '解除自己的抛锚状态，移除全图所有敌方浮标。', 350),
  trade: card('换位卡', '与不同位置的一名对手交换位置，再掷骰。换位本身不结算落点。', 650, 'player'),
  draw: card('渔获卡', '立即抽两张卡，手牌最多 5 张。', 650),
  coupon: card('地契卡', '本回合购地或升级费用减半，不含改建。', 900),
};

const ids = Object.keys(cards);
export function randomCard(rng) {
  return ids[rng(ids.length)];
}

function optionsFor(game, p, id) {
  if (['pilot', 'barrier'].includes(id)) {
    const options = [];
    for (let n = 1; n <= 6; n++) {
      const t = game.board[(p.pos + n) % game.board.length];
      if (id === 'barrier' && t.barrierTeam) continue;
      const unit = id === 'pilot' ? '点' : '格';
      options.push({ value: id === 'pilot' ? n : t.id, label: `${n} ${unit} · ${t.name}` });
    }
    return options;
  }
  if (['upgrade', 'storm'].includes(id)) {
    const options = [];
    for (const t of game.board) {
      if (!t.ownerId) continue;
      const team = game.players.find(q => q.id === t.ownerId).team;
      const improve = id === 'upgrade';
      if (improve ? (team !== p.team || t.level >= 3) : (team === p.team || t.level <= 1)) continue;
      options.push({ value: t.id, label: `${t.name} · 第 ${team} 队 · ${t.level} 级` });
    }
    return options;
  }
  if (cards[id].target === 'player') {
    return game.players.filter(q => !q.out && q.team !== p.team &&
      (id !== 'anchor' || !q.anchored) && (id !== 'trade' || q.pos !== p.pos) &&
      (id !== 'toll' || q.money > 0)).map(q => ({ value: q.id, label: `${q.name} · 第 ${q.team} 队` }));
  }
  return [];
}

// This also guards turnAction, so server and UI agree even if the client bypasses its controls.
export function cardOffer(game, player, id) {
  let reason = '';
  let options = [];
  if (!player || game.phase !== 'playing' || player.id !== game.activeId || game.step !== 'roll') {
    reason = '请在自己掷骰前使用';
  } else if (game.playedCard) reason = '本回合已经使用过卡片';
  else if (!player.cards.includes(id)) reason = '没有这张卡片';
  else if (id === 'shield' && player.shield) reason = '已经有护盾了';
  else if (player.anchored && ['pilot', 'boost', 'slow'].includes(id)) reason = '抛锚中，只能前进 1 格';
  else if (id === 'clean' && !player.anchored && !game.board.some(t => t.barrierTeam && t.barrierTeam !== player.team)) {
    reason = '当前没有需要清除的障碍';
  } else if (cards[id].target !== 'none') {
    options = optionsFor(game, player, id);
    if (!options.length) reason = '暂无可选目标';
  }
  return { id, ...cards[id], available: !reason, reason, options };
}

export function catalog(game, viewer) {
  return Object.fromEntries(ids.map(id => [id, cardOffer(game, viewer, id)]));
}
