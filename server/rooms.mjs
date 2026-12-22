import { randomBytes, randomInt } from 'node:crypto';
import {
  addPlayer, autoStep, check, createGame, leave, lobbyAction, snapshot, turnAction, updateHost,
} from './game.mjs';

const pollMs = 15_000;
const offlineMs = 35_000;
const expiryMs = 2 * 60 * 60 * 1000;
const playActions = new Set(['roll', 'card', 'buy', 'upgrade', 'shop', 'rebuild', 'end']);

class Room {
  constructor(code, now) {
    this.game = createGame(code);
    this.version = 0;
    this.playerNumber = 0;
    this.sessions = new Map();
    this.waiters = new Set();
    this.lastContact = now;
    this.nextBotStep = 0;
    this.timeoutTurn = 0;
  }

  nextId() {
    return 'p' + (++this.playerNumber);
  }

  join(body, now) {
    const id = this.nextId();
    addPlayer(this.game, id, body);
    updateHost(this.game);
    const token = randomBytes(24).toString('base64url');
    this.sessions.set(token, { id, seen: now });
    this.lastContact = now;
    this.changed();
    return this.read(token, now);
  }

  authenticate(token, now) {
    const session = this.sessions.get(token);
    check(session, '已离开房间或登录凭据无效', 401);
    this.lastContact = session.seen = now;
    const p = this.game.players.find(q => q.id === session.id);
    if (!p.online) {
      p.online = true;
      updateHost(this.game);
      this.changed();
    }
    return p.id;
  }

  read(token, now) {
    const me = this.authenticate(token, now);
    return { token, me, state: snapshot(this.game, me, this.version, now) };
  }

  changed() {
    this.version++;
    for (const wake of this.waiters) wake();
  }

  wait(signal) {
    check(this.waiters.size < 24, '房间请求过多，请稍后重试', 429);
    if (signal?.aborted) return;
    return new Promise(resolve => {
      const wake = () => {
        clearTimeout(timer);
        this.waiters.delete(wake);
        signal?.removeEventListener('abort', wake);
        resolve();
      };
      const timer = setTimeout(wake, pollMs);
      this.waiters.add(wake);
      signal?.addEventListener('abort', wake, { once: true });
    });
  }

  action(body, now) {
    const { type, token } = body;
    const id = this.authenticate(token, now);
    if (type === 'leave') {
      leave(this.game, id);
      this.sessions.delete(token);
    } else if (playActions.has(type)) {
      turnAction(this.game, id, body, now);
      this.timeoutTurn = 0;
      this.nextBotStep = now + 1100;
    } else {
      lobbyAction(this.game, id, body, now, () => this.nextId());
      if (type === 'kick') {
        for (const [key, session] of this.sessions) {
          if (session.id === body.playerId) this.sessions.delete(key);
        }
      }
      if (type === 'start') {
        this.nextBotStep = now + 1200;
        this.timeoutTurn = 0;
      }
    }
    this.changed();
    if (type === 'leave') return { ok: true };
    return this.read(token, now);
  }

  tick(now) {
    const game = this.game;
    for (const { id, seen } of this.sessions.values()) {
      if (now - seen < offlineMs) continue;
      const p = game.players.find(q => q.id === id);
      if (!p.online) continue;
      p.online = false;
      if (game.phase === 'lobby') p.ready = false;
      updateHost(game);
      this.changed();
    }
    if (game.phase !== 'playing') return;
    const active = game.players.find(q => q.id === game.activeId);
    // Do not make everyone wait another full timeout for each remaining step.
    if (now >= game.deadline) this.timeoutTurn = game.turn;
    if (this.timeoutTurn !== game.turn && !active.bot && active.online && !active.out) return;
    if (now < this.nextBotStep) return;
    const previousStep = game.step;
    autoStep(game, now);
    this.nextBotStep = now + (previousStep === 'roll' && game.dice ? 2000 : 1000);
    this.changed();
  }
}

export class Rooms {
  constructor(clock = Date.now) {
    this.clock = clock;
    this.rooms = new Map();
  }

  async request(path, body, signal) {
    const now = this.clock();
    if (path === '/api/create') {
      check(this.rooms.size < 500, '服务器房间已满，请稍后再试', 503);
      let code;
      do code = String(randomInt(100000, 1000000));
      while (this.rooms.has(code));
      const room = new Room(code, now);
      const result = room.join(body, now);
      this.rooms.set(code, room);
      return result;
    }
    const room = this.rooms.get(body.code);
    check(room, '没有找到该房间，请检查房间号', 404);
    room.tick(now);
    if (path === '/api/join') return room.join(body, now);
    if (path === '/api/action') {
      const result = room.action(body, now);
      if (!room.sessions.size) this.rooms.delete(body.code);
      return result;
    }
    room.authenticate(body.token, now);
    if (body.since === room.version) await room.wait(signal);
    if (signal?.aborted) return;
    return room.read(body.token, this.clock());
  }

  tick() {
    const now = this.clock();
    for (const [code, room] of this.rooms) {
      if (now - room.lastContact > expiryMs) this.rooms.delete(code);
      else room.tick(now);
    }
  }
}
