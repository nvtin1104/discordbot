// Mọi con số có thể chỉnh của bot nằm ở đây.
export const config = {
  message: { minXp: 15, maxXp: 25, cooldownMs: 60_000 },
  voice: { xpPerMinute: 10, minPeople: 2 },
  attendance: { xp: 50, points: 100, streakBonus: 10, maxStreakBonus: 100, milestones: { 7: 200, 30: 1000, 100: 5000 } },
  // Chuỗi máy chủ: đủ `goal` người điểm danh trong ngày thì mọi người đã điểm danh đều được thưởng.
  serverStreak: { goal: 3, points: 20, streakBonus: 5, maxPoints: 100 },
  welcome: { points: 100, text: 'Chào mừng {user} đến với **{server}**! 🎉' },
  levelUpPoints: 50, // nhân với level vừa đạt
  blackjack: { minBet: 10, maxBet: 1_000_000, timeoutMs: 120_000 },
  tieRefund: 0.5, // phần cược được trả lại khi hòa, từ 0 đến 1
  table: { maxPlayers: 6, timeoutMs: 120_000 },
  duel: { timeoutMs: 120_000 },
  prediction: { maxOpen: 5, maxOptions: 10, maxReward: 1_000_000, maxDurationMs: 30 * 86_400_000 },
  historySize: 15,
  topSize: 10,
};
