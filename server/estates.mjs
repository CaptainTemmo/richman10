const squares = [
  ['晴湾港', 'start'], ['贝壳街', 1200, '贝壳里'], ['风铃巷', 1400, '贝壳里'], ['漂流瓶', 'chance'],
  ['珊瑚湾', 3200], ['椰风巷', 1800, '椰风里'], ['风帆街', 2000, '椰风里'],
  ['补给站', 'shop'], ['浅滩街', 1600, '灯塔里'], ['灯塔巷', 1800, '灯塔里'], ['漂流瓶', 'chance'],
  ['海星湾', 3600], ['白帆港', 2200, '白帆里'], ['金砂滩', 2400, '白帆里'],
  ['海湾银行', 'bank'], ['鲸歌湾', 2000, '鲸歌里'], ['盐花街', 2200, '鲸歌里'], ['漂流瓶', 'chance'],
  ['云岛路', 4000], ['潮音巷', 2600, '晚霞里'], ['晚霞港', 2800, '晚霞里'],
  ['绿岛公园', 'park'], ['蓝礁湾', 2400, '星沙里'], ['星沙街', 2600, '星沙里'], ['漂流瓶', 'chance'],
  ['银月滩', 4400], ['珍珠湾', 3000, '日出里'], ['日出港', 3200, '日出里'],
];

export const buildings = {
  hotel: { id: 'hotel', name: '海景旅馆', description: '收取高额租金。' },
  yard: { id: 'yard', name: '快艇船厂', description: '业主每次经过起点时，每级额外抽 1 张卡，手牌上限 5 张。' },
  market: { id: 'market', name: '滨海集市', description: '每轮开始时，业主每级领取 200 现金。' },
};

const rates = {
  small: [50, 100, 200], hotel: [50, 80, 125], yard: [25, 45, 75], market: [20, 40, 60],
};

export function freshBoard() {
  return squares.map(([name, kind, district = null], id) => {
    const price = typeof kind === 'number' ? kind : 0;
    const size = !price ? null : district ? 'small' : 'large';
    return {
      id, name, type: price ? 'land' : kind, price, ownerId: null, level: 0, rent: 0,
      size, district, building: null, barrierTeam: null, chain: 0, bonus: 0,
      upgrade: price / 2, rebuild: size === 'large' ? price / 4 : 0,
    };
  });
}

function adjacency(game, tile, team) {
  if (!team || !tile.district) return 0;
  const neighbor = game.board.find(t => t.district === tile.district && t.id !== tile.id);
  return game.players.some(p => p.id === neighbor.ownerId && p.team === team) ? 25 : 0;
}

function rents(tile, plan, bonus = 0) {
  return rates[plan].map(percent => Math.round(tile.price * percent * (100 + bonus) / 10000));
}

// Update both ends of a district after a purchase, upgrade or insolvency.
export function refreshRents(game) {
  for (const tile of game.board) {
    if (!tile.price) continue;
    const owner = game.players.find(p => p.id === tile.ownerId);
    tile.bonus = adjacency(game, tile, owner?.team);
    tile.chain = tile.district && owner ? (tile.bonus ? 2 : 1) : 0;
    tile.rent = owner ? rents(tile, tile.building || 'small', tile.bonus)[tile.level - 1] : 0;
  }
}

function preview(game, tile, active) {
  const plans = tile.size === 'large' ? Object.values(buildings).map(plan => ({
    ...plan, rents: rents(tile, plan.id),
  })) : [];
  const bonus = tile.ownerId ? tile.bonus : adjacency(game, tile, active?.team);
  const values = tile.size === 'small' ? rents(tile, 'small', bonus) :
    plans.find(p => p.id === (tile.building || 'hotel'))?.rents ?? [];
  return { ...tile, plans, rents: values, nextRent: values[tile.level] ?? 0 };
}

export function landOptions(game, active) {
  const tile = active && game.board[active.pos];
  const factor = game.playedCard === 'coupon' ? 0.5 : 1;
  const open = game.phase === 'playing' && game.step !== 'roll' && !game.settled && !active.out;
  return {
    buyCost: (tile?.price ?? 0) * factor,
    upgradeCost: (tile?.upgrade ?? 0) * factor,
    canRebuild: open && tile.size === 'large' && tile.ownerId === active.id && active.money >= tile.rebuild,
    shopOpen: open && (tile.type === 'shop' || tile.type === 'start'),
  };
}

export function estateSnapshot(game, active) {
  return {
    buildings, ...landOptions(game, active),
    board: game.board.map(tile => preview(game, tile, active)),
  };
}
