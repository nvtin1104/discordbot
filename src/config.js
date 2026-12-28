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
      'Bạn bắt đầu từ Luyện Khí tầng 1. Hãy nhắn tin và vào voice để hấp thu linh khí, lịch luyện trừ yêu, cùng nhau đoạt cơ duyên rồi đột phá lên Đạo Tổ.',
    ].join('\n'),
  },
  realm: {
    baseQi: 100_000, // linh khí của Luyện Khí tầng 1
    // Dữ liệu có từ trước khi tăng độ khó được nhân linh khí một lần theo hệ số này. Đừng đổi khi chỉnh `baseQi`.
    oldQiRate: 2,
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
    chance: 0.7,
    chanceStep: 0.06,
    minChance: 0.2,
    failBonus: 0.05, // mỗi lần thất bại cộng vào lần sau
    loss: 0.25, // phần linh khí của cảnh giới bị mất khi thất bại
    waitMs: 3 * 3_600_000,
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
    spread: 0.5, // sát thương dao động, càng lớn thì kẻ yếu càng có cơ hội
    maxHaste: 25, // % tốc đánh cộng thêm tối đa
    burnTurns: 3,
    slowTurns: 2,
    counter: 1.05, // sát thương khi hệ công pháp khắc hệ đối thủ
  },
  technique: {
    price: 800, // công pháp Hoàng phẩm
    chatExp: 2,
    voiceExp: 1, // mỗi phút
    bookExp: 150, // học trùng bí tịch
    expStep: 60, // cấp n cần thêm expStep × (n - 1) thuần thục
    maxLevel: 10,
    levelBonus: 0.05, // mỗi cấp tăng tác dụng
    pureBonus: 0.1, // hợp hệ: thêm cho mỗi hệ linh căn ít hơn 5
    mismatch: 0.5, // không hợp hệ
    switchMs: 6 * 3_600_000, // chờ giữa hai lần đổi công pháp chủ tu
    inherit: 0.5, // thuần thục kế thừa khi học công pháp mới cùng hệ
    // Trọng số phẩm cấp khi nhận bí tịch.
    find: { hoang: 70, huyen: 25, dia: 4.5, thien: 0.5 },
    secretRealm: { hoang: 40, huyen: 45, dia: 13.5, thien: 1.5 },
  },
  skill: {
    prices: { main: 600, passive: 1000 }, // loại khác học từ Ngọc Giản
    slotLevels: [1, 4, 8], // cấp công pháp mở từng ô
    maxLevel: 5,
    expStep: 150,
    levelBonus: 0.05,
    bookExp: 150, // học trùng Ngọc Giản
    book: { sub: 75, ultimate: 25 }, // trọng số loại kỹ năng trong Ngọc Giản
    ownElement: 0.7, // tỉ lệ ra đúng hệ linh căn
  },
  // Phương thuốc linh căn: số dị vật cần, theo phẩm cấp hoặc số hệ hiện tại (từ 5 hệ xuống).
  root: {
    gradeCosts: [3, 8, 20],
    removeCosts: [1, 3, 8, 20],
    addCost: 2,
    changeCost: 2,
    cores: 1, // Yêu Đan mỗi lần luyện
    // Đan Phương hoặc dị vật rơi thêm, tính riêng cho mỗi người.
    secretRealmChance: 0.35,
    bossChance: 0.3,
  },
  // Cộng hưởng theo số thứ trùng hệ với thể chất trong linh căn và công pháp.
  physique: { resonance: [0.7, 1, 1.3] },
  // Cơ duyên nhận thể chất hoặc linh căn.
  fortune: {
    find: 0.04, // mỗi lần gặp cơ duyên riêng
    pity: 30, // sau bấy nhiêu lần không trúng thì chắc chắn trúng
    secretRealm: 0.05,
    breakthrough: { nhan: 0, dia: 0.1, thien: 0.2 },
    physiqueShare: 0.5, // còn lại là linh căn
    grades: { linh: 80, thanh: 18.5, than: 1.5 },
    // Trọng số loại thay đổi linh căn, xem roots.js. Nâng cấp và loại bỏ hiếm dần theo phẩm cấp và số hệ.
    rootWeights: { nang: [40, 15, 3], tru: [25, 25, 10, 3], hoan: 20, bo: 15 },
    openMs: 24 * 3_600_000,
    maxOffers: 3,
  },
  // Trang bị. `lures` là số đan dụ yêu mang được khi ô chưa nâng cấp.
  gear: {
    baseCapacity: 10, // sức chứa khi không có nhẫn và túi
    price: 150, // phàm phẩm trong cửa hàng
    maxLevel: 10, // của cả trang bị lẫn ô
    levelBonus: 0.05,
    slotBonus: 0.03,
    levelPoints: 80, // nhân với cấp và phẩm
    slotPoints: 250,
    slotOre: 2, // Huyền Thiết, nhân với cấp ô
    repairPoints: 1, // mỗi điểm độ bền, nhân với phẩm
    lures: 5,
  },
  journey: {
    will: 100, // nghị lực tối đa
    cost: 10, // mỗi chuyến đi
    regenMs: 10 * 60_000, // hồi 1 điểm
    pillsPerDay: 3, // Hồi Lực Đan
    // Trọng số chuyện gặp trên đường.
    outcomes: { calm: 15, stones: 20, item: 17, gear: 5, beast: 32, ambush: 11 },
    calmQi: 1000,
    minPoints: 15,
    maxPoints: 45,
    items: { linh_thao: 35, huyen_thiet: 40, khac: 25 }, // `khac` là vật phẩm cơ duyên bất kỳ
    grades: [70, 25, 5, 0, 0], // trọng số phẩm cấp trang bị nhặt được
    beasts: { thuong: 78, tinhanh: 20, boss: 2 },
    ambushers: { thuong: 80, tinhanh: 20 },
    ambushAttack: 1.1,
    luckFlee: 0.01,
    maxFlee: 0.95,
    lostWill: 15, // mất thêm khi thua mà không chết
    gearWear: 1, // độ bền mất mỗi trận
    gearWearLost: 5,
    bossBook: 0.15, // Yêu Vương rơi Ngọc Giản
    // `lure` là đan dụ loại này, `flee` tỉ lệ chạy thoát, `death` tỉ lệ chết khi thua, `kills` là điểm săn yêu cho nhiệm vụ đột phá,
    // `cores` là số Yêu Đan rơi ra với tỉ lệ `chance`, `gear` là tỉ lệ rơi trang bị với trọng số phẩm cấp `grades`.
    // Thắng thua rất nhạy với `power`: 1,02 là ngang sức người chưa cộng gì, 1,1 thì gần như luôn thua.
    kinds: {
      thuong: { lure: 'phu_thuong', power: 0.88, minPoints: 20, maxPoints: 50, qi: 1000, kills: 1, cores: 1, chance: 0.3, flee: 0.8, death: 0.15, gear: 0.05, grades: [70, 25, 5, 0, 0] },
      tinhanh: { lure: 'phu_tinhanh', power: 1.04, minPoints: 50, maxPoints: 120, qi: 3000, kills: 2, cores: 1, chance: 0.6, flee: 0.65, death: 0.25, gear: 0.12, grades: [40, 40, 17, 3, 0] },
      boss: { lure: 'phu_boss', power: 1.35, minPoints: 150, maxPoints: 350, qi: 8000, kills: 5, cores: 2, chance: 1, flee: 0.5, death: 0.35, gear: 0.5, grades: [0, 35, 45, 17, 3] },
    },
  },
  // Mỗi cặp chỉ được tính điểm tỉ thí và thưởng một trận mỗi ngày.
  // Trận đấu chiếu lại dần: tối đa `frames` lần sửa tin, cách nhau `frameMs`.
  pk: { frames: 8, frameMs: 1500, waitMs: 5 * 60_000, answerMs: 120_000, winScore: 2, loseScore: 1, points: 50 },
  find: {
    message: 0.02,
    voice: 0.003,
    perDay: 5,
    itemChance: 0.25,
    minPoints: 20,
    maxPoints: 100,
    realmBonus: 0.2, // linh thạch nhặt được thêm cho mỗi cảnh giới
    // Linh thạch chia theo khí vận cho những người vừa hoạt động, thêm mỗi người thì quỹ tăng `crowdBonus`.
    activeMs: 5 * 60_000,
    maxPeople: 5,
    crowdBonus: 0.5,
    finderWeight: 2,
  },
  // Sự kiện nhóm hiện ở kênh đang chat, hết giờ thì chia thưởng theo chỉ số. `weight` là trọng số gặp.
  world: { minWaitMs: 2 * 3_600_000, maxWaitMs: 4 * 3_600_000, activeMs: 10 * 60_000 },
  drop: { weight: 55, openMs: 180_000, minPoints: 100, maxPoints: 500, luckWeight: 0.1, realmWeight: 0.1 },
  secretRealm: {
    weight: 25,
    openMs: 300_000,
    minPoints: 300,
    maxPoints: 900,
    minQi: 20_000,
    maxQi: 60_000,
    power: 1.5, // so với chiến lực trung bình của những người vừa hoạt động
    soloPower: 1, // khi chỉ có một người hoạt động
    // Chiến lực cả nhóm so với bí cảnh: dưới `low` được nửa thưởng, từ `high` được gấp rưỡi.
    low: 0.7,
    high: 1.4,
    lootChance: 0.25, // mỗi người
    bookChance: 0.5, // vật phẩm rơi ra là Bí Tịch hoặc Ngọc Giản, mỗi loại một nửa
  },
  raid: {
    weight: 20,
    openMs: 300_000,
    minPoints: 200,
    maxPoints: 600,
    minQi: 10_000,
    maxQi: 30_000,
    power: 1.4,
    soloPower: 1,
    peoplePerCore: 2,
    lostShare: 0.01, // người tham gia mất khi thua, so với linh khí cả cảnh giới
    ignoredShare: 0.02, // những người vừa hoạt động mất khi không ai ra đánh
  },
  // Kiếp nạn cá nhân khi nhắn tin hoặc treo voice.
  woe: {
    message: 0.01,
    voice: 0.0015,
    perDay: 3,
    maxLostShare: 0.05, // tổng linh khí mất mỗi ngày
    safeTier: 3, // Luyện Khí đến tầng này được miễn
    kinds: { tau_hoa: 40, tam_ma: 30, danh_len: 30 },
    minLostShare: 0.01, // tẩu hỏa nhập ma
    maxTauHoaShare: 0.03,
    ambushShare: 0.02,
    debuffMs: 2 * 3_600_000,
    speed: 0.7,
    combat: 0.8,
  },
  // Sự kiện quản trị tạo qua AI: nhân linh khí cả máy chủ, hoặc mở ngay một sự kiện nhóm.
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
