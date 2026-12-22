import { cardOffer, cards, handLimit } from './cards.mjs';
import { landOptions } from './estates.mjs';

const reserve = 800;

function pickCard(game, p) {
  const { players, board } = game;
  const player = id => players.find(q => q.id === id);
  const ally = tile => player(tile.ownerId)?.team === p.team;
  const danger = tile => tile.ownerId && !ally(tile) && !p.shield;
  const path = [];
  // Only examine reachable destinations. A float ends the route even on a high roll.
  for (let d = 1; d <= 6; d++) {
    const t = board[(p.pos + d) % board.length];
    path.push(t);
    if (t.barrierTeam && t.barrierTeam !== p.team) break;
  }
  function value(tile) {
    const lap = tile.id < p.pos ? 3 : 0;
    if (tile.type === 'bank') return 10;
    if (tile.type === 'park' && !p.shield) return 4;
    if (danger(tile)) return -5;
    if (tile.ownerId && ally(tile) && tile.level < 3 && tile.upgrade + reserve <= p.money) return 6 + lap;
    if (!tile.price || tile.ownerId || tile.price + reserve > p.money) return lap;
    if (tile.size === 'large') return 9 + lap;
    if (board.some(other => other.district === tile.district && ally(other))) return 8 + lap;
    return 5 + lap;
  }

  let bestScore = 0;
  let best = { type: 'roll' };
  function offer(card, score, target) {
    if (score > bestScore) {
      bestScore = score;
      best = { type: 'card', card, target };
    }
  }
  for (const card of new Set(p.cards)) {
    const { available, options } = cardOffer(game, p, card);
    if (!available) continue;
    switch (card) {
      case 'bonus': offer(card, 12); break;
      case 'boost': offer(card, 3); break;
      case 'slow': offer(card, value(path[0])); break;
      case 'shield': if (path.some(danger)) offer(card, 8); break;
      case 'clean': offer(card, p.anchored || path.length < 6 ? 12 : 2); break;
      case 'draw': if (p.cards.length < handLimit) offer(card, 4); break;
      case 'coupon': if (path.some(t => t.price && !t.ownerId)) offer(card, 6); break;
      default:
        for (const { value: target } of options) {
          const t = board[target];
          switch (card) {
            case 'pilot': if (path[target - 1]) offer(card, value(path[target - 1]), target); break;
            case 'upgrade': offer(card, 10 + t.rent / 1000, target); break;
            case 'storm': offer(card, 7 + t.rent / 1000, target); break;
            case 'toll': offer(card, 5 + Math.min(800, player(target).money) / 200, target); break;
            case 'barrier': if (ally(t) || t.type === 'chance') offer(card, ally(t) ? 6 + t.rent / 1000 : 1, target); break;
            case 'anchor': {
              const next = board[(player(target).pos + 1) % board.length];
              offer(card, ally(next) ? 9 : 1, target);
              break;
            }
            case 'trade': if (player(target).pos > p.pos + 5) offer(card, 5, target); break;
          }
        }
    }
  }
  return best;
}

// Decisions only inspect public information and this seat's hand.
export function decide(game, p) {
  if (game.step === 'roll') return game.playedCard ? { type: 'roll' } : pickCard(game, p);
  const tile = game.board[p.pos];
  const { buyCost, upgradeCost, canRebuild, shopOpen } = landOptions(game, p);
  const roundsLeft = game.maxRounds === 0 ? Infinity : game.maxRounds - game.round;
  if (game.step === 'buy' && p.money >= buyCost + reserve) {
    if (tile.size === 'small') return { type: 'buy' };
    const building = roundsLeft <= 4 ? 'hotel' : ['hotel', 'market', 'yard'][p.avatar % 3];
    return { type: 'buy', building };
  }
  if (game.step === 'upgrade' && p.money >= upgradeCost + reserve) return { type: 'upgrade' };
  if (canRebuild && tile.building !== 'hotel' && roundsLeft < 4 && p.money >= tile.rebuild + reserve) {
    return { type: 'rebuild', building: 'hotel' };
  }
  if (shopOpen && p.cards.length < handLimit && roundsLeft > 0) {
    const choice = ['pilot', 'upgrade', 'shield', 'bonus'].find(id =>
      !p.cards.includes(id) && p.money >= cards[id].price + reserve);
    if (choice) return { type: 'shop', card: choice };
  }
  return { type: 'end' };
}
