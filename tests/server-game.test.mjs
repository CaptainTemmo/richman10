import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, addPlayer, lobbyAction, turnAction, autoStep, snapshot } from '../server/game.mjs';

test('duplicate nicknames are distinguishable within a room', () => {
  const game = createGame('123456');
  for (let i = 0; i < 6; i++) {
    addPlayer(game, 'p' + i, { name: '同名玩家同名玩家同名', avatar: 0 });
  }
  assert.equal(new Set(game.players.map(p=>p.name)).size, 6);
  assert.ok(game.players.every(p=>[...p.name].length<=10));
});

function match(count = 2) {
  const game = createGame('123456');
  for (let i = 0; i < count; i++) {
    addPlayer(game, 'p' + i, { name: '玩家' + i, avatar: i });
    game.players[i].ready = true;
  }
  lobbyAction(game, 'p0', { type: 'start' }, 0);
  return game;
}

function act(game, type, fields = {}, ...random) {
  turnAction(game, game.activeId, { turn: game.turn, type, ...fields }, 0, () => random.shift() ?? 0);
}

test('turn validation, purchases, rent and upgrade decisions are authoritative', () => {
  const g = match();
  assert.equal(g.board.length, 28);
  assert.equal(g.round, 1);
  assert.equal(g.deadline, 30000);
  assert.throws(() => act(g, 'end'), /先掷骰/);
  assert.throws(() => act(g, 'buy'), /不能/);
  assert.throws(() => act(g, 'roll', { turn: 0 }), /回合已变化/);
  assert.throws(() => turnAction(g, 'p1', { type: 'roll', turn: 1 }, 0), /还没轮到/);
  act(g, 'roll', { dice: 6 });
  const [a, b] = g.players;
  const tile = g.board[1];
  assert.equal(a.pos, 1);
  assert.equal(g.step, 'buy');
  assert.throws(() => act(g, 'roll'), /不能/);
  assert.throws(() => act(g, 'upgrade'), /不能/);
  act(g, 'buy', { price: 0, tile: 8 });
  assert.equal(a.money, 12000 - tile.price);
  assert.equal(tile.ownerId, a.id);
  assert.equal(tile.rent, tile.price / 2);
  assert.throws(() => act(g, 'buy'), /不能/);
  assert.equal(snapshot(g, a.id).players[0].assets, 12000);
  act(g, 'end');
  act(g, 'roll');
  assert.equal(b.money, 12000 - tile.rent);
  assert.equal(a.money, 12000 - tile.price + tile.rent);
  assert.equal(g.step, 'end');
  act(g, 'end');
  assert.equal(g.round, 2);
  assert.equal(g.turn, 3);
  a.pos = 0;
  act(g, 'roll');
  assert.equal(g.step, 'upgrade');
  act(g, 'upgrade');
  assert.equal(tile.level, 2);
  assert.equal(tile.rent, tile.price);
});

test('teammates may improve property up to level three without paying rent', () => {
  const g = match(3);
  const [a, b] = g.players;
  b.team = a.team;
  const tile = g.board[1];
  act(g, 'roll');
  act(g, 'buy');
  act(g, 'end');
  act(g, 'roll');
  assert.equal(b.money, 12000);
  act(g, 'upgrade');
  assert.equal(tile.ownerId, a.id);
  assert.equal(b.money, 12000 - tile.upgrade);
  assert.equal(snapshot(g, a.id).scores[0].assets, 24000);
  act(g, 'end');
  act(g, 'roll', {}, 1);
  act(g, 'end');
  a.pos = 0;
  act(g, 'roll');
  act(g, 'upgrade');
  assert.equal(tile.rent, tile.price * 2);
  act(g, 'end');
  b.pos = 0;
  act(g, 'roll');
  assert.equal(g.step, 'end');
  assert.throws(() => act(g, 'upgrade'), /不能/);
});

test('private hands, card limits, two dice, wrapping and shields', () => {
  const g = match();
  const [a, b] = g.players;
  const view = snapshot(g, a.id);
  assert.deepEqual(view.players[0].cards, ['shield', 'boost', 'pilot', 'barrier']);
  assert.deepEqual(view.players[1].cards, []);
  assert.equal(view.players[1].cardCount, 4);
  assert.throws(() => act(g, 'card', { card: 'slow' }), /没有/);
  a.pos = 23;
  act(g, 'card', { card: 'boost' });
  assert.equal(snapshot(g, a.id).usedCard, true);
  assert.throws(() => act(g, 'card', { card: 'shield' }), /已经使用/);
  act(g, 'roll', {}, 0, 4, 2);
  assert.deepEqual(g.diceFaces, [1, 5]);
  assert.equal(g.dice, 6);
  assert.equal(a.money, 14000);
  assert.deepEqual(a.cards, ['shield', 'pilot', 'barrier', 'slow']);
  assert.deepEqual(g.lastMove, { turn: 1, playerId: a.id, from: 23, steps: 6, to: 1 });
  act(g, 'buy');
  act(g, 'end');
  b.shield = true;
  assert.throws(() => act(g, 'card', { card: 'shield' }), /已有|已经有/);
  b.shield = false;
  act(g, 'card', { card: 'shield' });
  act(g, 'roll');
  assert.equal(b.money, 12000);
  assert.equal(b.shield, false);
  act(g, 'end');
  act(g, 'card', { card: 'slow' });
  act(g, 'roll', {}, 5);
  assert.deepEqual(g.diceFaces, [1]);
  assert.equal(a.pos, 2);
});

test('all special tiles, hand cap, bonus card and insufficient funds', () => {
  const g = match(6);
  const [a, b, c, d, e, f] = g.players;
  a.pos = 6;
  act(g, 'roll');
  assert.equal(a.cards.length, 5);
  act(g, 'end');
  b.pos = 13;
  act(g, 'roll');
  assert.equal(b.money, 13500);
  act(g, 'end');
  c.pos = 20;
  act(g, 'roll');
  assert.ok(c.shield);
  act(g, 'end');
  d.pos = 27;
  d.cards.push('bonus');
  act(g, 'roll');
  assert.equal(d.cards.length, 5);
  assert.equal(d.pos, 0);
  assert.equal(d.money, 14000);
  act(g, 'end');
  e.cards.push('bonus');
  act(g, 'card', { card: 'bonus' });
  act(g, 'roll', {}, 2, 1);
  assert.equal(e.money, 12000 + 1500 - 800);
  act(g, 'end');
  f.money = 50;
  act(g, 'roll');
  assert.equal(g.step, 'end');
});

test('insolvency transfers only available cash, releases land and ends the match', () => {
  const g = match();
  const [a, b] = g.players;
  act(g, 'roll');
  act(g, 'buy');
  act(g, 'end');
  act(g, 'roll', {}, 1);
  act(g, 'buy');
  act(g, 'end');
  a.money = 1;
  const before = b.money;
  act(g, 'roll');
  assert.equal(b.money, before + 1);
  assert.equal(a.money, 0);
  assert.ok(a.out);
  assert.equal(g.board[1].ownerId, null);
  assert.equal(g.board[1].level, 0);
  assert.equal(g.board[1].rent, 0);
  assert.equal(g.phase, 'finished');
  assert.deepEqual(g.winnerTeams, [b.team]);
  assert.throws(() => lobbyAction(g, b.id, { type: 'rematch' }), /仅房主/);
  lobbyAction(g, a.id, { type: 'rematch' });
  assert.equal(g.phase, 'lobby');
  assert.ok(g.board.every(t => !t.ownerId));
  assert.equal(b.ready, false);
  assert.equal(a.money, 12000);
  assert.equal(a.out, false);
  assert.equal(g.turn, 0);
});

test('the last round skips eliminated seats and supports joint victories', () => {
  const g = match(3);
  g.round = g.maxRounds;
  g.players[2].out = true;
  g.players[2].money = 0;
  for (let i = 0; i < 2; i++) {
    act(g, 'roll');
    act(g, 'end');
  }
  assert.equal(g.phase, 'finished');
  assert.deepEqual(g.winnerTeams, [1, 2]);
});

test('automated matches for two through six seats finish within the turn limit', () => {
  let number = 571;
  const rng = n => (number = number * 16807 % 2147483647) % n;
  for (let count = 2; count <= 6; count++) {
    for (let run = 0; run < 12; run++) {
      const g = match(count);
      const teams = 2 + run % (count - 1);
      g.players.forEach((p, index) => { p.team = 1 + index % teams; });
      g.maxRounds = [10, 20, 30][run % 3];
      let steps = 0;
      while (g.phase === 'playing') {
        autoStep(g, ++steps * 1000, rng);
        assert.ok(steps <= 4 * count * g.maxRounds);
        assert.ok(g.players.every(p => p.money >= 0 && p.pos < 28 && p.cards.length <= 5));
        assert.ok(g.board.every(t => t.level <= 3 && !!t.level === !!t.ownerId));
      }
      assert.ok(g.winnerTeams.length);
      assert.ok(g.turn <= g.maxRounds * count);
      assert.ok(g.logs.length <= 40);
    }
  }
});
