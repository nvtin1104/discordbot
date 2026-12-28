// Mọi con số có thể chỉnh của bot nằm ở đây. Danh mục đan dược nằm trong src/items.js.
export const config = {
  // Linh khí nhận được, trước khi nhân với tốc độ tu luyện.
  message: { minQi: 750, maxQi: 1250, cooldownMs: 60_000 },
  // Treo một mình hoặc tắt tiếng vẫn được linh khí nhưng chỉ bằng `idleRate`.
  voice: { qiPerMinute: 500, minPeople: 2, idleRate: 0.5 },
  attendance: { qi: 5000, points: 100, streakBonus: 10, maxStreakBonus: 100, milestones: { 7: 200, 30: 1000, 100: 5000 } },
  // Chuỗi máy chủ: đủ `goal` người điểm danh trong ngày thì mọi người đã điểm danh đều được thưởng.
  serverStreak: { goal: 3, points: 20, streakBonus: 5, maxPoints: 100 },
  welcome: { points: 100, text: 'Chào mừng {user} đến với **{server}**! 🎉' },
  realm: {
    baseQi: 10_000, // linh khí của Luyện Khí tầng 1
    growth: 2.2, // mỗi cảnh giới cần gấp bao nhiêu lần cảnh giới trước
    tierStep: 0.15, // mỗi tầng cần thêm bao nhiêu phần so với tầng 1
    speedStep: 0.25, // mỗi cảnh giới tu luyện nhanh thêm bao nhiêu
    tierPoints: 40, // linh thạch mỗi tầng, nhân với thứ tự cảnh giới
    announceTiers: [4, 7, 10],
  },
  breakthrough: {
    // Nhiệm vụ: đủ tin nhắn HOẶC đủ phút treo voice, `Step` cộng thêm cho mỗi cảnh giới.
    messages: 50,
    messagesStep: 30,
    minutes: 120,
    minutesStep: 60,
    chance: 0.8,
    chanceStep: 0.06,
    minChance: 0.25,
    failBonus: 0.05, // mỗi lần thất bại cộng vào lần sau
    loss: 0.2, // phần linh khí của cảnh giới bị mất khi thất bại
    waitMs: 2 * 3_600_000,
    points: 500, // nhân với thứ tự cảnh giới mới
    potential: 3,
  },
  // Tác dụng của mỗi điểm chỉ số.
  stats: { speed: 0.05, luckChance: 0.01, luckFind: 0.05, guard: 0.03, maxGuard: 0.8 },
  pillsPerDay: 5, // đan tăng linh khí
  find: {
    message: 0.02,
    voice: 0.003,
    perDay: 5,
    itemChance: 0.25,
    minPoints: 20,
    maxPoints: 100,
    realmBonus: 0.2, // linh thạch nhặt được thêm cho mỗi cảnh giới
  },
  // Cơ duyên thả ở kênh đang chat, ai bấm trước thì nhận.
  drop: { minWaitMs: 2 * 3_600_000, maxWaitMs: 4 * 3_600_000, openMs: 600_000, minPoints: 100, maxPoints: 500 },
  blackjack: { minBet: 10, maxBet: 1_000_000, timeoutMs: 120_000 },
  tieRefund: 0.5, // phần cược được trả lại khi hòa, từ 0 đến 1
  table: { maxPlayers: 6, timeoutMs: 120_000 },
  duel: { timeoutMs: 120_000 },
  prediction: { maxOpen: 5, maxOptions: 10, maxReward: 1_000_000, maxDurationMs: 30 * 86_400_000 },
  historySize: 15,
  topSize: 10,
};
