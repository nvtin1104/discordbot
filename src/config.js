// Mọi con số có thể chỉnh của bot nằm ở đây. Danh mục đan dược nằm trong src/items.js.
export const config = {
  // Linh khí nhận được, trước khi nhân với tốc độ tu luyện.
  message: { minQi: 750, maxQi: 1250, cooldownMs: 60_000 },
  // Treo một mình hoặc tắt tiếng vẫn được linh khí nhưng chỉ bằng `idleRate`.
  voice: { qiPerMinute: 500, minPeople: 2, idleRate: 0.5 },
  attendance: { qi: 5000, points: 100, streakBonus: 10, maxStreakBonus: 100, milestones: { 7: 200, 30: 1000, 100: 5000 } },
  // Chuỗi máy chủ: đủ `goal` người điểm danh trong ngày thì mọi người đã điểm danh đều được thưởng.
  serverStreak: { goal: 2, points: 20, streakBonus: 5, maxPoints: 100 },
  welcome: {
    points: 100,
    text: [
      '⚔️ Chào mừng người chơi {user} đến với thế giới tu tiên **{server}**!',
      'Bạn bắt đầu từ Luyện Khí tầng 1. Hãy nhắn tin và vào voice để hấp thu linh khí, săn yêu thú, tranh cơ duyên rồi đột phá lên Đạo Tổ.',
    ].join('\n'),
  },
  realm: {
    baseQi: 50_000, // linh khí của Luyện Khí tầng 1
    growth: 2.2, // mỗi cảnh giới cần gấp bao nhiêu lần cảnh giới trước
    tierStep: 0.15, // mỗi tầng cần thêm bao nhiêu phần so với tầng 1
    speedStep: 0.25, // mỗi cảnh giới tu luyện nhanh thêm bao nhiêu
    tierPoints: 40, // linh thạch mỗi tầng, nhân với thứ tự cảnh giới
    announceTiers: [4, 7, 10],
  },
  breakthrough: {
    // Hoạt động tính từ lúc viên mãn, `Step` cộng thêm cho mỗi cảnh giới. Chỉ cần xong một số loại, xem `activities`.
    messages: 100,
    messagesStep: 50,
    minutes: 240, // treo voice
    minutesStep: 120,
    talk: 90, // phút mở mic trong voice có từ 2 người
    talkStep: 45,
    live: 60, // phút bật Go Live hoặc camera
    liveStep: 30,
    activities: [1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3], // số loại hoạt động phải xong, theo cảnh giới hiện tại
    days: [1, 3, 7, 14, 30, 45, 60, 90, 120, 150, 180, 240], // số ngày đã ở máy chủ
    // Điểm săn yêu và tỉ thí tính từ lúc vào cảnh giới.
    kills: 5,
    killsStep: 3,
    pkFrom: 1, // từ Trúc Cơ trở lên mới cần tỉ thí
    pk: 2,
    pkStep: 1,
    cores: 1, // Yêu Đan
    coresStep: 1,
    chance: 0.8,
    chanceStep: 0.06,
    minChance: 0.25,
    failBonus: 0.05, // mỗi lần thất bại cộng vào lần sau
    loss: 0.2, // phần linh khí của cảnh giới bị mất khi thất bại
    waitMs: 2 * 3_600_000,
    points: 500, // nhân với thứ tự cảnh giới mới
  },
  // Tác dụng của mỗi điểm chỉ số.
  stats: { speed: 0.05, luckChance: 0.01, luckFind: 0.05, guard: 0.03, maxGuard: 0.8 },
  pillsPerDay: 5, // đan tăng linh khí
  maxBuffMs: 12 * 3_600_000, // đan tăng tốc dùng nối tiếp được tối đa bao lâu
  combat: {
    hp: 500,
    attack: 60,
    defense: 40,
    crit: 0.05,
    growth: 1.5, // mỗi cảnh giới mạnh gấp bao nhiêu lần
    tierStep: 0.04,
    stat: 0.05, // mỗi điểm chỉ số
    luckCrit: 0.01,
    maxCrit: 0.5,
    critDamage: 1.8,
    maxRounds: 40,
  },
  hunt: {
    waitMs: 5 * 60_000,
    perDay: 10,
    // `kills` là điểm săn yêu cho nhiệm vụ đột phá, `cores` là số Yêu Đan rơi ra với tỉ lệ `chance`.
    kinds: {
      thuong: { power: 0.8, minPoints: 20, maxPoints: 50, qi: 1000, kills: 1, cores: 1, chance: 0.3 },
      tinhanh: { power: 1, minPoints: 50, maxPoints: 120, qi: 3000, kills: 2, cores: 1, chance: 0.6 },
      boss: { power: 1.3, minPoints: 150, maxPoints: 350, qi: 8000, kills: 5, cores: 2, chance: 1 },
    },
  },
  // Mỗi cặp chỉ được tính điểm tỉ thí và thưởng một trận mỗi ngày.
  pk: { waitMs: 5 * 60_000, answerMs: 120_000, winScore: 2, loseScore: 1, points: 50 },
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
  // Sự kiện quản trị tạo qua AI: nhân linh khí cả máy chủ, hoặc thả ngay một cơ duyên.
  event: { maxRate: 3, minMs: 10 * 60_000, maxMs: 24 * 3_600_000, maxPoints: 1000 },
  // Trợ lý AI, chỉ có trên bản Cloudflare.
  ai: {
    model: '@cf/google/gemma-4-26b-a4b-it',
    questionsPerDay: 20, // mỗi người
    // Cloudflare miễn phí 10.000 Neurons mỗi ngày cho cả tài khoản, dừng sớm để không vượt.
    neuronsPerDay: 8000,
    neuronsPerToken: { input: 9091 / 1e6, output: 27_273 / 1e6 }, // theo bảng giá của model
    failedNeurons: 60, // tính cho lần gọi lỗi, vì không biết đã tốn bao nhiêu
    maxTokens: 1500,
    maxQuestion: 1000,
    timeoutMs: 45_000,
    draftMs: 10 * 60_000,
    memoryMs: 15 * 60_000,
    memoryTurns: 3,
  },
  blackjack: { minBet: 10, maxBet: 1_000_000, timeoutMs: 120_000 },
  tieRefund: 0.5, // phần cược được trả lại khi hòa, từ 0 đến 1
  table: { maxPlayers: 6, timeoutMs: 120_000 },
  duel: { timeoutMs: 120_000 },
  prediction: { maxOpen: 5, maxOptions: 10, maxReward: 1_000_000, maxDurationMs: 30 * 86_400_000 },
  historySize: 15,
  topSize: 10,
};
