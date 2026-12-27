// Mọi con số có thể chỉnh của bot nằm ở đây.
export const config = {
  message: { minXp: 15, maxXp: 25, cooldownMs: 60_000 },
  voice: { xpPerMinute: 10, minPeople: 2 },
  attendance: { xp: 50, points: 100, streakBonus: 10, maxStreakBonus: 100 },
  levelUpPoints: 50, // nhân với level vừa đạt
  blackjack: { minBet: 10, maxBet: 1_000_000, timeoutMs: 120_000 },
  topSize: 10,
};
