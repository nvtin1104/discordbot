import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoFinish, canStand, compare, hit, kind, payout, score, shuffledDeck, stand, startGame } from '../src/games/blackjack.js';

const c = (text) => text.split(' ').map((face) => ({ face, suit: '♠' }));
// Bài được rút từ cuối: 2 lá người chơi, 2 lá nhà cái, rồi các lá tiếp theo.
const deck = (text) => c(text).reverse();

test('bộ bài có 52 lá khác nhau', () => {
  assert.equal(new Set(shuffledDeck().map((x) => x.face + x.suit)).size, 52);
});

test('cách tính A', () => {
  assert.equal(score(c('A 6')), 17);
  assert.equal(score(c('A 5 5')), 21);
  assert.equal(score(c('A 5 6')), 21);
  assert.equal(score(c('A 9 K')), 20);
  assert.equal(score(c('A A 9')), 21);
  assert.equal(score(c('K Q 5')), 25);
});

test('thứ tự bài và trả thưởng', () => {
  assert.deepEqual(['A A', 'A K', '2 3 4 5 6', 'K 5 7', 'K 9'].map((x) => kind(c(x))), ['xi-bang', 'xi-dach', 'ngu-linh', 'bust', 'normal']);
  assert.equal(payout(c('A A'), c('A K'), 10), 30);
  assert.equal(payout(c('2 3 4 5 6'), c('K A'), 10), 0);
  assert.equal(payout(c('2 3 4 5 6'), c('7 7 7'), 10), 30);
  assert.equal(payout(c('K 9'), c('K 8'), 10), 20);
  assert.equal(payout(c('K 8'), c('9 9'), 10), 5); // hòa trả lại một nửa
  assert.equal(payout(c('K 8'), c('9 9'), 15), 7); // làm tròn xuống
  assert.equal(compare(c('K 5 7'), c('K 6 8')), 'tie');
  assert.equal(compare(c('K 5 7'), c('K 7')), 'lose');
});

test('chưa đủ 16 không được dằn', () => {
  const game = startGame(deck('5 6 K 8 9'));
  stand(game);
  assert.equal(game.over, false);
  hit(game);
  assert.ok(canStand(game));
  stand(game);
  assert.equal(game.over, true);
});

test('xì dách kết thúc ngay; nhà cái rút đến 17', () => {
  assert.equal(startGame(deck('A K 5 6')).over, true);
  assert.equal(startGame(deck('5 6 A K')).over, true);
  const game = startGame(deck('K 9 5 6 2 7'));
  stand(game);
  assert.equal(score(game.dealer), 20);
});

test('tự kết thúc luôn dừng', () => {
  for (let i = 0; i < 2000; i += 1) {
    const game = startGame();
    autoFinish(game);
    assert.ok(game.over && game.player.length <= 5 && game.dealer.length <= 5);
  }
});
