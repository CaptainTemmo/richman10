import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, addPlayer, lobbyAction, snapshot, turnAction, autoStep } from '../server/game.mjs';

function setup(...teams) {
  const game = createGame('456789');
  teams.forEach((team, i) => {
    addPlayer(game, 'p' + i, { name: '水手' + i, avatar: i });
    game.players[i].team = team;
    game.players[i].ready = true;
  });
  lobbyAction(game, 'p0', { type: 'start' }, 0);
  return game;
}

const view = (g, viewer = g.activeId) => snapshot(g, viewer, 1, 0);
const active = g => g.players.find(p => p.id === g.activeId);

function act(g, type, data = {}, ...rolls) {
  turnAction(g, g.activeId, { ...data, turn: g.turn, type }, 10, () => rolls.shift() ?? 0);
}

function land(g, id) {
  active(g).pos = (id + 27) % 28;
  act(g, 'roll');
  assert.equal(active(g).pos, id);
}

function skip(g) {
  land(g, 21);
  act(g, 'end');
}

test('a district boosts adjacent allies, and updates both rents when one owner goes bankrupt', () => {
  const g = setup(1, 1, 2);
  const [a, b] = g.players;
  const { board } = view(g);
  assert.equal(board.filter(t => t.size === 'small').length, 16);
  assert.deepEqual(board.filter(t => t.size === 'large').map(t => t.id), [4, 11, 18, 25]);
  assert.equal(new Set(board.filter(t => t.district).map(t => t.district)).size, 8);
  land(g, 1);
  act(g, 'buy');
  assert.equal(g.board[1].rent, 600);
  act(g, 'end');
  land(g, 2);
  assert.equal(view(g).board[2].nextRent, 875);
  act(g, 'buy');
  assert.deepEqual(g.board.slice(1, 3).map(t => [t.chain, t.bonus, t.rent]), [[2, 25, 750], [2, 25, 875]]);
  act(g, 'end');
  land(g, 1);
  assert.equal(active(g).money, 12000 - 750);
  assert.equal(a.money, 12000 - 1200 + 750);
  act(g, 'end');
  skip(g);
  skip(g);
  land(g, 5);
  act(g, 'buy');
  act(g, 'end');
  a.shield = false;
  a.money = 1;
  land(g, 5);
  assert.ok(a.out);
  assert.equal(g.board[1].ownerId, null);
  assert.equal(g.board[2].ownerId, b.id);
  assert.deepEqual([g.board[2].chain, g.board[2].bonus, g.board[2].rent], [1, 0, 700]);
});

test('large sites offer three business plans, with exclusive upgrade or rebuild decisions', () => {
  const g = setup(1, 1, 2);
  const [a] = g.players;
  land(g, 4);
  const t = view(g).board[4];
  assert.deepEqual(t.plans.map(plan => plan.id), ['hotel', 'yard', 'market']);
  assert.deepEqual(t.rents, [1600, 2560, 4000]);
  assert.equal(t.nextRent, 1600);
  for (const building of ['toString', 'invalid', ['hotel'], null]) {
    assert.throws(() => act(g, 'buy', { building }), /无效/);
    assert.equal(a.money, 12000);
  }
  act(g, 'buy', { building: 'market', price: -1000 });
  assert.equal(a.money, 8800);
  assert.equal(g.board[4].rent, 640);
  assert.equal(view(g).canRebuild, false);
  assert.throws(() => act(g, 'rebuild', { building: 'hotel' }), /不能改建/);
  act(g, 'end');
  land(g, 4);
  assert.equal(view(g).canRebuild, false);
  assert.throws(() => act(g, 'rebuild', { building: 'hotel' }), /不能改建/);
  act(g, 'upgrade');
  assert.equal(g.board[4].level, 2);
  assert.equal(g.board[4].rent, 1280);
  act(g, 'end');
  skip(g);
  assert.equal(a.money, 9200, 'market pays the owner each new round');
  land(g, 4);
  assert.ok(view(g).canRebuild);
  assert.throws(() => act(g, 'rebuild', { building: 'market' }), /其他建筑/);
  act(g, 'upgrade');
  assert.equal(a.money, 7600);
  act(g, 'end');
  skip(g);
  skip(g);
  assert.equal(a.money, 8200);
  land(g, 4);
  assert.equal(g.step, 'end');
  assert.ok(view(g).canRebuild);
  assert.equal(view(g).board[4].nextRent, 0);
  act(g, 'rebuild', { building: 'hotel', price: 0 });
  assert.equal(a.money, 7400);
  assert.equal(g.board[4].level, 3);
  assert.equal(g.board[4].rent, 4000);
  assert.throws(() => act(g, 'upgrade'), /不能/);
  assert.throws(() => act(g, 'rebuild', { building: 'yard' }), /不能改建/);
  act(g, 'end');
  skip(g);
  skip(g);
  assert.equal(a.money, 7400, 'rebuilding replaces the passive');
});

test('shipyard grants cards on crossing the port, and shops enforce the hand cap, prices and one purchase', () => {
  const g = setup(1, 2);
  const [a] = g.players;
  land(g, 4);
  act(g, 'buy', { building: 'yard' });
  assert.equal(g.board[4].rent, 800);
  act(g, 'end');
  skip(g);
  a.cards = [];
  land(g, 0);
  assert.equal(a.cards.length, 2);
  assert.ok(view(g).shopOpen);
  const money = a.money;
  assert.throws(() => act(g, 'shop', { card: 'constructor' }), /无效/);
  act(g, 'shop', { card: 'pilot', price: -1 });
  assert.equal(a.money, money - 900);
  assert.equal(a.cards.at(-1), 'pilot');
  assert.ok(!view(g).shopOpen);
  assert.throws(() => act(g, 'shop', { card: 'storm' }), /不能购买/);
  act(g, 'end');
  land(g, 7);
  assert.ok(view(g).shopOpen);
  assert.equal(active(g).cards.length, 5);
  assert.throws(() => act(g, 'shop', { card: 'boost' }), /已满/);
  act(g, 'end');
  a.money = 250;
  land(g, 7);
  assert.throws(() => act(g, 'shop', { card: 'boost' }), /不足/);
});

test('targeted dice, float placement and interruption handle wraparound, allied immunity and actual steps', () => {
  const g = setup(1, 1, 2);
  const [a, b, c] = g.players;
  a.pos = 26;
  const info = view(g);
  assert.equal(Object.keys(info.catalog).length, 14);
  assert.deepEqual(info.catalog.barrier.options.map(o => o.value), [27, 0, 1, 2, 3, 4]);
  assert.deepEqual(info.catalog.pilot.options.map(o => o.value), [1, 2, 3, 4, 5, 6]);
  assert.equal(view(g, b.id).catalog.pilot.available, false);
  assert.equal(view(g, b.id).catalog.pilot.options.length, 0);
  for (const target of [5, 26, '0', [0], undefined]) {
    assert.throws(() => act(g, 'card', { card: 'barrier', target }), /无效/);
    assert.equal(a.cards.length, 4);
    assert.equal(g.playedCard, null);
  }
  act(g, 'card', { card: 'barrier', target: 0 });
  assert.equal(g.board[0].barrierTeam, 1);
  act(g, 'roll', {}, 3);
  assert.equal(a.pos, 2);
  assert.equal(g.board[0].barrierTeam, 1);
  act(g, 'end');
  b.pos = 27;
  assert.throws(() => act(g, 'card', { card: 'barrier', target: 0 }), /无效/);
  act(g, 'card', { card: 'pilot', target: 4 });
  act(g, 'roll');
  assert.equal(b.pos, 3);
  assert.equal(g.board[0].barrierTeam, 1);
  act(g, 'end');
  c.pos = 26;
  assert.throws(() => act(g, 'card', { card: 'pilot', target: '4' }), /无效/);
  act(g, 'card', { card: 'pilot', target: 6 });
  assert.equal(g.playedTarget, 6);
  act(g, 'roll');
  assert.deepEqual(g.diceFaces, [6]);
  assert.equal(g.lastMove.steps, 2);
  assert.equal(c.pos, 0);
  assert.equal(c.money, 14000);
  assert.equal(g.board[0].barrierTeam, null);
});

test('target options bar teammates and insolvent players, and swap does not collect pass rewards', () => {
  const g = setup(1, 1, 2, 3);
  const [a, b, c, d] = g.players;
  d.out = true;
  a.cards = ['anchor', 'toll', 'trade', 'clean'];
  a.pos = 25;
  c.pos = 1;
  for (const card of ['anchor', 'toll', 'trade']) {
    assert.deepEqual(view(g).catalog[card].options.map(o => o.value), [c.id]);
    assert.throws(() => act(g, 'card', { card, target: b.id }), /无效/);
  }
  act(g, 'card', { card: 'trade', target: c.id });
  assert.deepEqual([a.pos, c.pos, a.money, c.money], [1, 25, 12000, 12000]);
  act(g, 'roll');
  act(g, 'end');
  skip(g);
  skip(g);
  c.money = 50;
  act(g, 'card', { card: 'toll', target: c.id });
  assert.equal(a.money, 12050);
  assert.equal(c.money, 0);
  assert.ok(!c.out);
  skip(g);
  skip(g);
  skip(g);
  act(g, 'card', { card: 'anchor', target: c.id });
  assert.ok(c.anchored);
  skip(g);
  skip(g);
  assert.throws(() => act(g, 'card', { card: 'boost' }), /抛锚/);
  act(g, 'roll', {}, 5);
  assert.deepEqual(g.diceFaces, [1]);
  assert.ok(!c.anchored);
  act(g, 'end');
  assert.equal(view(g).catalog.clean.available, false);
  a.anchored = true;
  g.board[4].barrierTeam = 1;
  g.board[6].barrierTeam = 2;
  act(g, 'card', { card: 'clean' });
  assert.ok(!a.anchored);
  assert.equal(g.board[4].barrierTeam, 1);
  assert.equal(g.board[6].barrierTeam, null);
});

test('discount applies to real cash costs and upgrade and storm enforce ownership and level caps', () => {
  const g = setup(1, 2);
  const [a, b] = g.players;
  a.cards = ['coupon', 'coupon', 'upgrade'];
  a.money = 900;
  act(g, 'card', { card: 'coupon' });
  land(g, 1);
  assert.equal(view(g).buyCost, 600);
  assert.equal(g.step, 'buy');
  act(g, 'buy');
  assert.equal(a.money, 300);
  assert.equal(view(g).players[0].assets, 1500);
  assert.equal(g.board[1].rent, 600);
  act(g, 'end');
  skip(g);
  act(g, 'card', { card: 'coupon' });
  land(g, 1);
  assert.equal(view(g).upgradeCost, 300);
  act(g, 'upgrade');
  assert.equal(a.money, 0);
  act(g, 'end');
  skip(g);
  assert.deepEqual(view(g).catalog.upgrade.options.map(o => o.value), [1]);
  act(g, 'card', { card: 'upgrade', target: 1 });
  assert.equal(g.board[1].level, 3);
  assert.equal(g.board[1].rent, 2400);
  skip(g);
  b.cards = ['storm'];
  assert.throws(() => act(g, 'card', { card: 'storm', target: 2 }), /无效/);
  act(g, 'card', { card: 'storm', target: 1 });
  assert.equal(g.board[1].level, 2);
  assert.equal(g.board[1].rent, 1200);
});

test('draw respects the hand limit and does not expose newly drawn identities', () => {
  const g = setup(1, 2);
  active(g).cards = ['draw', 'bonus', 'boost', 'pilot'];
  act(g, 'card', { card: 'draw' }, 0, 1);
  const own = view(g).players[0];
  assert.deepEqual(own.cards, ['bonus', 'boost', 'pilot', 'shield', 'boost']);
  const other = view(g, 'p1');
  assert.equal(other.players[0].cardCount, 5);
  assert.deepEqual(other.players[0].cards, []);
  assert.ok(!JSON.stringify(other.logs).includes('护航'));
  assert.throws(() => act(g, 'shop', { card: 'draw' }), /不能/);
});

test('insolvency closes businesses and only removes barriers if the entire team is out', () => {
  for (const teammate of [false, true]) {
    const g = setup(1, 2, teammate ? 1 : 3, 4);
    const [a] = g.players;
    land(g, 4);
    act(g, 'buy', { building: 'market' });
    act(g, 'end');
    land(g, 5);
    act(g, 'buy');
    act(g, 'end');
    skip(g);
    skip(g);
    a.money = 5;
    g.board[8].barrierTeam = 1;
    land(g, 5);
    assert.ok(a.out);
    assert.equal(g.board[8].barrierTeam, teammate ? 1 : null);
    assert.equal(g.board[4].building, null);
    assert.equal(g.board[4].rent, 0);
    autoStep(g, 1);
    assert.equal(g.activeId, 'p1');
    skip(g);
    skip(g);
    skip(g);
    assert.equal(g.round, 3);
    assert.equal(g.activeId, 'p1');
    assert.equal(a.money, 0);
  }
});

test('the four extra events award an escort, draw cards, pay the night market or clear floats', () => {
  const g = setup(1, 2, 3, 4);
  act(g, 'roll', {}, 2, 5);
  assert.ok(active(g).shield);
  act(g, 'end');
  active(g).cards = [];
  act(g, 'roll', {}, 2, 6, 0, 1);
  assert.deepEqual(active(g).cards, ['shield', 'boost']);
  act(g, 'end');
  act(g, 'roll', {}, 2, 7);
  assert.equal(active(g).money, 12300);
  act(g, 'end');
  g.board[9].barrierTeam = 1;
  g.board[15].barrierTeam = 4;
  act(g, 'roll', {}, 2, 8);
  assert.ok(g.board.every(t => !t.barrierTeam));
});

test('bot targets a large development, purchases it and buys a card at the next stop', () => {
  const g = setup(1, 2);
  const p = active(g);
  autoStep(g, 100);
  assert.equal(g.playedCard, 'pilot');
  assert.equal(g.playedTarget, 4);
  autoStep(g, 200);
  assert.equal(p.pos, 4);
  autoStep(g, 300);
  assert.equal(g.board[4].building, 'hotel');
  autoStep(g, 400);
  skip(g);
  p.cards = [];
  land(g, 7);
  autoStep(g, 500);
  assert.equal(p.cards.length, 2);
  assert.equal(p.cards.at(-1), 'pilot');
  autoStep(g, 600);
  assert.equal(g.activeId, 'p1');
});
