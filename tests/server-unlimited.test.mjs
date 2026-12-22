import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { addPlayer, autoStep, createGame, lobbyAction, snapshot, turnAction } from '../server/game.mjs';
import { createServer } from '../server/index.mjs';
import { decide } from '../server/strategy.mjs';

test('HTTP clients synchronize unlimited rounds and only the lobby host can select it', async t => {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  async function post(path, body, expected = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, expected, data.error);
    return data;
  }
  const host = await post('create', { name: '甲', avatar: 0 });
  const code = host.state.code;
  const guest = await post('join', { code, name: '乙', avatar: 1 });
  const action = (who, type, args = {}, status) =>
    post('action', { code, token: who.token, type, ...args }, status);
  const baseline = await action(host, 'rounds', { maxRounds: 30 });
  await action(guest, 'rounds', { maxRounds: 0 }, 403);
  const poll = post('state', { code, token: guest.token, since: baseline.state.version });
  const selected = await action(host, 'rounds', { maxRounds: 0 });
  const observed = await poll;
  assert.equal(observed.state.maxRounds, 0);
  assert.equal(observed.state.version, selected.state.version);
  for (const maxRounds of [undefined, null, false, '0', -1, .5, 31, [0]]) {
    await action(host, 'rounds', { maxRounds }, 400);
  }
  const unchanged = await post('state', { code, token: guest.token });
  assert.equal(unchanged.state.version, selected.state.version);
  assert.equal(unchanged.state.maxRounds, 0);
  await action(guest, 'ready', { ready: true });
  const started = await action(host, 'start');
  await action(host, 'rounds', { maxRounds: 10 }, 409);
  const resumed = await post('state', { code, token: guest.token });
  for (const { state } of [started, resumed]) {
    assert.equal(state.maxRounds, 0);
    assert.equal(state.phase, 'playing');
    assert.equal(state.round, 1);
    assert.equal(state.activeId, host.me);
    assert.match(state.logs[0], /无限/);
  }
});

function start(teams, maxRounds = 0) {
  const g = createGame('123456');
  teams.forEach((team, i) => {
    const id = 'p' + i;
    addPlayer(g, id, { name: '船员' + i, avatar: i });
    lobbyAction(g, id, { type: 'team', team }, 0);
    if (i) lobbyAction(g, id, { type: 'ready', ready: true }, 0);
  });
  lobbyAction(g, g.hostId, { type: 'rounds', maxRounds }, 0);
  lobbyAction(g, g.hostId, { type: 'start' }, 0);
  return g;
}

// Roll one and always take the first event, keeping outcomes reproducible.
function act(g, type, options = {}) {
  turnAction(g, g.activeId, { type, turn: g.turn, ...options }, g.turn * 100, () => 0);
}

test('unlimited play continues past 30 rounds and pays market dividends at each new round', () => {
  for (const limit of [0, 30]) {
    const g = start([1, 2], limit);
    const [owner, guest] = g.players;
    act(g, 'card', { card: 'pilot', target: 4 });
    act(g, 'roll');
    act(g, 'buy', { building: 'market' });
    act(g, 'end');
    for (let round = 1; round <= 36; round++) {
      assert.equal(g.activeId, guest.id);
      act(g, 'roll');
      const before = owner.money;
      act(g, 'end');
      if (round === limit) {
        assert.equal(g.phase, 'finished');
        assert.equal(g.round, 30);
        assert.equal(owner.money, before);
        break;
      }
      assert.equal(g.phase, 'playing');
      assert.equal(g.round, round + 1);
      assert.equal(g.turn, 2 * round + 1);
      assert.equal(g.activeId, owner.id);
      assert.equal(owner.money, before + 200);
      assert.deepEqual(g.winnerTeams, []);
      act(g, 'roll');
      act(g, 'end');
    }
    if (!limit) {
      const state = snapshot(g, guest.id, 1, 1);
      assert.equal(state.round, 37);
      assert.equal(state.maxRounds, 0);
      assert.ok(state.logs.length <= 40);
    }
  }
});

test('only the last surviving team wins, then rematch resets bankruptcies and keeps unlimited play', () => {
  const g = start([1, 2, 2, 3, 1]);
  const [host, first, second, last, ally] = g.players;
  act(g, 'roll');
  act(g, 'buy');
  act(g, 'end');
  g.board[9].barrierTeam = 2;
  for (const debtor of [first, second, last]) {
    assert.equal(g.activeId, debtor.id);
    debtor.money = 1;
    act(g, 'roll');
    assert.ok(debtor.out);
    assert.equal(g.board[9].barrierTeam, debtor === first ? 2 : null);
    if (debtor === last) break;
    assert.equal(g.phase, 'playing');
    assert.deepEqual(g.winnerTeams, []);
    autoStep(g, 1000);
  }
  assert.ok(!host.out && !ally.out);
  assert.equal(g.phase, 'finished');
  assert.deepEqual(g.winnerTeams, [1]);
  assert.equal(g.activeId, null);
  assert.equal(g.deadline, 0);
  assert.throws(() => lobbyAction(g, ally.id, { type: 'rematch' }, 0), { status: 403 });
  lobbyAction(g, host.id, { type: 'rematch' }, 0);
  assert.equal(g.maxRounds, 0);
  assert.equal(g.phase, 'lobby');
  assert.equal(g.round, 0);
  assert.deepEqual(g.winnerTeams, []);
  assert.ok(g.board.every(t => !t.ownerId && !t.barrierTeam));
  assert.ok(g.players.every(p => !p.out && p.money === 12000 && p.ready === (p === host)));
  for (const p of g.players.slice(1)) lobbyAction(g, p.id, { type: 'ready', ready: true }, 0);
  lobbyAction(g, host.id, { type: 'start' }, 0);
  assert.equal(g.phase, 'playing');
  assert.equal(g.round, 1);
  assert.equal(g.maxRounds, 0);
});

test('a solvent team with exactly zero assets ranks ahead of an eliminated team on zero', () => {
  const g = start([6, 6, 1]);
  const survivor = g.players[1];
  for (const player of g.players) {
    // Move to the bottle and trigger the 800 maintenance bill for each seat.
    player.pos = 2;
    player.money = player === survivor ? 800 : 799;
    turnAction(g, player.id, { type: 'roll', turn: g.turn }, 0, sides => sides === 6 ? 0 : 1);
    assert.equal(player.out, player !== survivor);
    if (g.phase === 'playing') act(g, 'end');
  }
  const state = snapshot(g, survivor.id, 1, 1);
  assert.equal(state.phase, 'finished');
  assert.deepEqual(state.winnerTeams, [6]);
  assert.deepEqual(state.scores, [{ team: 6, assets: 0 }, { team: 1, assets: 0 }]);
});

test('late unlimited bots keep long-term businesses and shop instead of using final-round tactics', () => {
  const g = start([1, 2]);
  const [, bot] = g.players;
  bot.bot = true;
  g.round = 150;
  const finalRound = () => decide({ ...g, round: 30, maxRounds: 30 }, bot);
  const passHost = () => { act(g, 'roll'); act(g, 'end'); };
  passHost();
  act(g, 'card', { card: 'pilot', target: 4 });
  act(g, 'roll');
  assert.deepEqual(finalRound(), { type: 'buy', building: 'hotel' });
  autoStep(g, 500);
  assert.equal(g.board[4].building, 'market');
  act(g, 'end');
  passHost();
  bot.pos = 3;
  g.board[4].level = 3;
  act(g, 'roll');
  assert.deepEqual(finalRound(), { type: 'rebuild', building: 'hotel' });
  autoStep(g, 1000);
  assert.equal(g.board[4].building, 'market');
  assert.equal(g.activeId, g.hostId);
  passHost();
  bot.cards = [];
  bot.pos = 6;
  act(g, 'roll');
  assert.equal(finalRound().type, 'end');
  autoStep(g, 1500);
  assert.equal(bot.cards.at(-1), 'pilot');
  assert.equal(bot.cards.length, 2);
});
