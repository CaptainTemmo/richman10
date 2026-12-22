import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server/index.mjs';
import { Rooms } from '../server/rooms.mjs';

function login({ state, token }) {
  return { code: state.code, token };
}

async function serve(t) {
  const server = createServer({ webRoot: fileURLToPath(new URL('.', import.meta.url)) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, options = {}) => fetch(base + path, options);
  async function post(path, body, status = 200) {
    const res = await request('/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, status, data.error);
    if (status !== 200) assert.ok(data.error);
    return data;
  }
  return { request, post };
}

test('HTTP API, mobile preflight, static paths and request validation', async t => {
  const { request, post } = await serve(t);
  assert.deepEqual(await (await request('/api/health')).json(), { ok: true });
  const options = await request('/api/action', {
    method: 'OPTIONS', headers: { Origin: 'capacitor://localhost', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  const file = await request('/server-api.test.mjs?x=1');
  assert.equal(file.status, 200);
  assert.match(file.headers.get('content-type'), /javascript/);
  await file.text();
  assert.equal((await request('/..%2fserver/index.mjs')).status, 404);
  assert.equal((await request('/..%5Cserver%5Cindex.mjs')).status, 404);
  assert.equal((await request('/.env')).status, 404);
  assert.equal((await request('/api/create')).status, 405);
  assert.equal((await request('/api/create', { method: 'POST', body: '{}' })).status, 415);
  await post('create', { name: ' ', avatar: 0 }, 400);
  await post('create', { name: '<script>', avatar: 0 }, 400);
  await post('create', { name: '测试', avatar: 6 }, 400);
  await post('create', { name: 'x'.repeat(5000), avatar: 0 }, 413);
  await post('create', null, 400);
  await post('join', { name: '测试', avatar: 0, code: '123456' }, 404);
});

test('two independent HTTP clients synchronize, join four bots and play on six teams', async t => {
  const { post } = await serve(t);
  const a = await post('create', { name: '船长', avatar: 0 });
  const code = a.state.code;
  assert.match(code, /^\d{6}$/);
  assert.equal(a.state.hostId, a.me);
  const poll = post('state', { ...login(a), since: a.state.version });
  const b = await post('join', { code, name: '游客', avatar: 0 });
  const update = await poll;
  assert.equal(update.state.version, b.state.version);
  assert.equal(update.state.players.length, 2);
  assert.notEqual(a.token, b.token);
  assert.ok(!JSON.stringify(update).includes(b.token));
  assert.deepEqual(update.state.players.map(p => p.avatar), [0, 1]);
  const action = (who, type, args = {}, status) => post('action', { ...login(who), type, ...args }, status);
  await post('state', { code, token: 'invalid' }, 401);
  await action(b, 'addBot', {}, 403);
  await action(b, 'team', { team: 1, playerId: a.me }, 403);
  await action(a, 'start', {}, 400);
  await action(b, 'avatar', { avatar: 0 }, 409);
  await action(b, 'avatar', { avatar: 4 });
  await action(b, 'team', { team: 1 });
  await action(b, 'ready', { ready: true });
  await action(a, 'start', {}, 400);
  await action(a, 'team', { team: 2, playerId: b.me });
  await action(a, 'rounds', { maxRounds: 10 });
  for (let i = 0; i < 4; i++) await action(a, 'addBot');
  await action(a, 'addBot', {}, 409);
  const { state } = await action(a, 'start');
  assert.equal(state.maxRounds, 10);
  assert.equal(state.phase, 'playing');
  assert.equal(state.activeId, a.me);
  assert.equal(state.players.filter(p => p.bot).length, 4);
  assert.equal(new Set(state.players.map(p => p.team)).size, 6);
  assert.equal(new Set(state.players.map(p => p.avatar)).size, 6);
  assert.deepEqual(state.players[1].cards, []);
  await post('join', { code, name: '新来者', avatar: 5 }, 409);
  await action(b, 'roll', { turn: 1 }, 409);
  await action(a, 'card', { turn: 1, card: 'boost' });
  const roll = await action(a, 'roll', { turn: 1 });
  const other = await post('state', login(b));
  assert.deepEqual(other.state.lastMove, roll.state.lastMove);
  assert.equal(other.state.diceFaces.length, 2);
  assert.deepEqual(other.state.players[1].cards, ['shield', 'boost', 'pilot', 'barrier']);
  await action(a, 'roll', { turn: 1 }, 409);
  const next = await action(a, 'end', { turn: 1 });
  assert.equal(next.state.activeId, b.me);
  assert.deepEqual(await action(a, 'leave'), { ok: true });
  await post('state', login(a), 401);
  const reconnected = await post('state', login(b));
  assert.equal(reconnected.state.hostId, b.me);
  assert.ok(reconnected.state.players[0].bot);
  await action(b, 'leave');
  await post('state', login(b), 404);
});

test('HTTP clients see the same target and construction, and rejected choices leave the hand intact', async t => {
  const { post } = await serve(t);
  const host = await post('create', { name: '甲', avatar: 0 });
  const guest = await post('join', { name: '乙', avatar: 1, code: host.state.code });
  const action = (who, type, params = {}, status) =>
    post('action', { ...login(who), type, turn: 1, ...params }, status);
  await action(guest, 'ready', { ready: true });
  const started = await action(host, 'start');
  await action(host, 'card', { card: 'pilot', target: -1 }, 400);
  const initial = await post('state', login(host));
  assert.equal(initial.state.version, started.state.version);
  assert.deepEqual(initial.state.players[0].cards, started.state.players[0].cards);
  const { state } = await action(host, 'card', { card: 'pilot', target: 4 });
  assert.equal(state.playedTarget, 4);
  const rolled = await action(host, 'roll');
  assert.equal(rolled.state.board[4].size, 'large');
  assert.equal(rolled.state.players[0].pos, 4);
  await action(host, 'buy', { building: '__proto__' }, 400);
  const bought = await action(host, 'buy', { building: 'market', price: 1 });
  assert.equal(bought.state.players[0].money, 8800);
  assert.equal(bought.state.board[4].building, 'market');
  const observer = await post('state', login(guest));
  assert.deepEqual(bought.state.board, observer.state.board);
  assert.deepEqual(observer.state.players[0].cards, []);
  assert.equal(observer.state.players[0].cardCount, 3);
});

test('a timed out card user retains their chosen die and can rejoin before the next automatic action', async () => {
  let now = 0;
  const rooms = new Rooms(() => now);
  const a = await rooms.request('/api/create', { name: '甲', avatar: 0 });
  const b = await rooms.request('/api/join', { code: a.state.code, name: '乙', avatar: 1 });
  const act = (who, type, params = {}) => rooms.request('/api/action', { ...login(who), type, turn: 1, ...params });
  await act(b, 'ready', { ready: true });
  await act(a, 'start');
  await act(a, 'card', { card: 'pilot', target: 4 });
  now = 20_000;
  await rooms.request('/api/state', login(b));
  now = 36_000;
  rooms.tick();
  const other = await rooms.request('/api/state', login(b));
  assert.equal(other.state.hostId, b.me);
  assert.equal(other.state.players[0].online, false);
  assert.equal(other.state.players[0].pos, 4);
  assert.equal(other.state.step, 'buy');
  now += 200;
  const back = await rooms.request('/api/state', login(a));
  assert.ok(back.state.players[0].online);
  assert.equal(back.state.playedTarget, 4);
  assert.equal(back.state.players[0].cards.length, 3);
  await act(a, 'buy', { building: 'yard' });
  now += 3_000;
  rooms.tick();
  const resolved = await rooms.request('/api/state', login(a));
  assert.equal(resolved.state.step, 'end');
  assert.equal(resolved.state.activeId, a.me);
  assert.equal(resolved.state.board[4].building, 'yard');
  await assert.rejects(act(a, 'rebuild', { building: 'hotel' }), /不能改建/);
});

test('a shop long poll discloses only a count and shared price tier to observers', async () => {
  const rooms = new Rooms();
  const a = await rooms.request('/api/create', { name: '甲', avatar: 0 });
  const b = await rooms.request('/api/join', { code: a.state.code, name: '乙', avatar: 1 });
  const act = (who, type, params = {}) => rooms.request('/api/action', { ...login(who), type, turn: 1, ...params });
  await act(b, 'ready', { ready: true });
  await act(a, 'start');
  rooms.rooms.get(a.state.code).game.players[0].pos = 6;
  await act(a, 'card', { card: 'pilot', target: 1 });
  const { state } = await act(a, 'roll');
  assert.ok(state.shopOpen);
  const poll = rooms.request('/api/state', { ...login(b), since: state.version });
  const bought = await act(a, 'shop', { card: 'bonus' });
  assert.equal(bought.state.players[0].cards.at(-1), 'bonus');
  const other = await poll;
  assert.deepEqual(other.state.players[0].cards, []);
  assert.equal(other.state.players[0].cardCount, 5);
  assert.doesNotMatch(other.state.logs.at(-1), /补给卡/);
  const items = Object.values(other.state.catalog);
  for (const item of items) {
    assert.ok(items.some(option => option.id !== item.id && option.price === item.price));
    assert.ok(!item.available && !item.options.length);
  }
  await assert.rejects(act(a, 'shop', { card: 'bonus' }), /不能购买/);
});

test('kick invalidates outstanding polls and a replacement seat gets a new id', async () => {
  const rooms = new Rooms();
  const a = await rooms.request('/api/create', { name: '甲', avatar: 0 });
  const join = () => rooms.request('/api/join', { code: a.state.code, name: '乙', avatar: 1 });
  const b = await join();
  const pending = rooms.request('/api/state', { ...login(b), since: b.state.version });
  await rooms.request('/api/action', { ...login(a), type: 'kick', playerId: b.me });
  await assert.rejects(pending, { status: 401 });
  const c = await join();
  assert.notEqual(c.me, b.me);
  await assert.rejects(rooms.request('/api/state', login(b)), { status: 401 });
});

test('six simultaneous human seats finish a ten-round game over HTTP', async t => {
  const { post } = await serve(t);
  const host = await post('create', { name: '船长', avatar: 0 });
  const guests = await Promise.all([1, 2, 3, 4, 5].map(i =>
    post('join', { name: '水手' + i, avatar: 0, code: host.state.code })));
  const seats = new Map([host, ...guests].map(client => [client.me, login(client)]));
  const send = (client, type, data = {}) => post('action', { ...client, type, ...data });
  await Promise.all(guests.map(p => send(login(p), 'ready', { ready: true })));
  await send(login(host), 'rounds', { maxRounds: 10 });
  let { state } = await send(login(host), 'start');
  assert.equal(state.players.length, 6);
  assert.equal(new Set(state.players.map(p => p.avatar)).size, 6);
  assert.ok(state.players.every(p => !p.bot));
  while (state.phase === 'playing') {
    const { turn, activeId } = state;
    assert.ok(turn <= 60);
    const who = seats.get(activeId);
    const rolled = await send(who, 'roll', { turn });
    assert.ok(rolled.state.dice >= 1 && rolled.state.dice <= 6);
    const next = await send(who, 'end', { turn });
    assert.ok(next.state.version > state.version);
    state = next.state;
  }
  assert.equal(state.phase, 'finished');
  assert.equal(state.turn, 60);
  const results = await Promise.all(guests.map(p => post('state', login(p))));
  for (const result of results) assert.deepEqual(result.state.scores, state.scores);
});

test('host handoff, reconnect, automatic turns, replay and inactive room expiry', async () => {
  let now = 0;
  const rooms = new Rooms(() => now);
  const a = await rooms.request('/api/create', { name: '甲', avatar: 0 });
  const b = await rooms.request('/api/join', { code: a.state.code, name: '乙', avatar: 1 });
  const action = (who, type, args = {}) => rooms.request('/api/action', { ...login(who), type, ...args });
  now = 20000;
  await rooms.request('/api/state', login(b));
  now = 36000;
  rooms.tick();
  const offline = await rooms.request('/api/state', login(b));
  assert.equal(offline.state.hostId, b.me);
  assert.ok(!offline.state.players[0].online);
  await assert.rejects(action(b, 'start'), /上线并准备/);
  const resumed = await rooms.request('/api/state', login(a));
  assert.ok(resumed.state.players[0].online);
  await action(a, 'ready', { ready: true });
  await action(b, 'rounds', { maxRounds: 10 });
  const start = await action(b, 'start');
  now += 29999;
  rooms.tick();
  assert.equal((await rooms.request('/api/state', login(a))).state.version, start.state.version);
  now += 1;
  rooms.tick();
  const after = await rooms.request('/api/state', login(a));
  assert.ok(after.state.version > start.state.version);
  assert.ok(after.state.usedCard || after.state.dice);
  await action(a, 'leave');
  for (let i = 0; i < 85; i++) {
    now += 31000;
    rooms.tick();
    await rooms.request('/api/state', login(b));
  }
  const final = await rooms.request('/api/state', login(b));
  assert.equal(final.state.phase, 'finished');
  assert.ok(final.state.winnerTeams.length > 0);
  const again = await action(b, 'rematch');
  assert.equal(again.state.phase, 'lobby');
  assert.ok(again.state.players[0].bot);
  now += 7200001;
  rooms.tick();
  await assert.rejects(rooms.request('/api/state', login(b)), { status: 404 });
});
