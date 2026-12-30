import { randomInt } from 'node:crypto';
import { config } from '../config.js';

const SUITS = ['♠', '♣', '♦', '♥'];
const FACES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const PLAYER_MIN = 16;
const DEALER_MIN = 17;
const MAX_CARDS = 5;

const STRENGTH = { bust: 0, normal: 1, 'ngu-linh': 2, 'xi-dach': 3, 'xi-bang': 4 };

export function shuffledDeck() {
  const deck = SUITS.flatMap((suit) => FACES.map((face) => ({ face, suit })));
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const isTen = (card) => ['10', 'J', 'Q', 'K'].includes(card.face);

/** Tổng cao nhất không quá 21 (A = 11, 10 hoặc 1), hoặc tổng thấp nhất nếu đã quắc. */
export function score(cards) {
  let totals = [0];
  for (const card of cards) {
    const values = card.face === 'A' ? [1, 10, 11] : [isTen(card) ? 10 : Number(card.face)];
    totals = totals.flatMap((total) => values.map((value) => total + value));
  }
  const valid = totals.filter((total) => total <= 21);
  return valid.length ? Math.max(...valid) : Math.min(...totals);
}

export function kind(cards) {
  if (cards.length === 2) {
    const aces = cards.filter((card) => card.face === 'A').length;
    if (aces === 2) return 'xi-bang';
    if (aces === 1 && cards.some(isTen)) return 'xi-dach';
  }
  if (score(cards) > 21) return 'bust';
  return cards.length >= MAX_CARDS ? 'ngu-linh' : 'normal';
}

/** 'win', 'lose' hoặc 'tie' từ phía người chơi. */
export function compare(player, dealer) {
  const kinds = [kind(player), kind(dealer)];
  let diff = STRENGTH[kinds[0]] - STRENGTH[kinds[1]];
  if (diff === 0 && kinds[0] === 'normal') diff = score(player) - score(dealer);
  if (diff === 0) return 'tie';
  return diff > 0 ? 'win' : 'lose';
}

/** Phần cược trả lại khi hòa, làm tròn xuống. */
export const tieRefund = (bet) => Math.floor(bet * config.tieRefund);

/** Tổng điểm trả lại, gồm cả tiền cược. */
export function payout(player, dealer, bet) {
  const result = compare(player, dealer);
  if (result === 'lose') return 0;
  if (result === 'tie') return tieRefund(bet);
  return kind(player) === 'normal' ? bet * 2 : bet * 3;
}

const isNatural = (cards) => ['xi-bang', 'xi-dach'].includes(kind(cards));

export function startGame(deck = shuffledDeck()) {
  const game = { deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], over: false };
  game.over = isNatural(game.player) || isNatural(game.dealer);
  return game;
}

export const canStand = (game) => !game.over && score(game.player) >= PLAYER_MIN;

function dealerPlays(game) {
  while (score(game.dealer) < DEALER_MIN && game.dealer.length < MAX_CARDS) game.dealer.push(game.deck.pop());
  game.over = true;
}

/** Bàn nhiều người: mỗi người một tay bài, cùng đấu với một nhà cái. */
export function startTable(ids, deck = shuffledDeck()) {
  const hands = ids.map((id) => ({ id, cards: [deck.pop(), deck.pop()], done: false }));
  const table = { deck, hands, dealer: [deck.pop(), deck.pop()], over: false };
  for (const hand of hands) hand.done = isNatural(hand.cards) || isNatural(table.dealer);
  if (isNatural(table.dealer)) table.over = true;
  else finishTable(table);
  return table;
}

function finishTable(table) {
  if (table.hands.every((hand) => hand.done)) dealerPlays(table);
}

export function tableHit(table, hand) {
  if (hand.done) return;
  hand.cards.push(table.deck.pop());
  if (kind(hand.cards) !== 'normal') hand.done = true;
  finishTable(table);
}

/** Trả về false nếu chưa đủ điểm để dằn. */
export function tableStand(table, hand) {
  if (score(hand.cards) < PLAYER_MIN) return false;
  hand.done = true;
  finishTable(table);
  return true;
}

export function autoFinishTable(table) {
  for (const hand of table.hands) {
    while (!hand.done) if (!tableStand(table, hand)) tableHit(table, hand);
  }
}

export function hit(game) {
  if (game.over) return;
  game.player.push(game.deck.pop());
  if (kind(game.player) !== 'normal') dealerPlays(game);
}

export function stand(game) {
  if (canStand(game)) dealerPlays(game);
}

/** Hết giờ: rút đến khi đủ 16 rồi dằn. */
export function autoFinish(game) {
  while (!game.over) {
    if (canStand(game)) stand(game);
    else hit(game);
  }
}
