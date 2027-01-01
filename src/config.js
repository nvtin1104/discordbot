import realms from './catalog/canh-gioi.json' with { type: 'json' };
import battle from './catalog/chien-dau.json' with { type: 'json' };
import powers from './catalog/than-thong.json' with { type: 'json' };
import techniques from './catalog/cong-phap.json' with { type: 'json' };
import skills from './catalog/ky-nang.json' with { type: 'json' };
import fortunes from './catalog/ky-ngo.json' with { type: 'json' };
import alchemy from './catalog/luyen-dan.json' with { type: 'json' };
import forge from './catalog/luyen-khi.json' with { type: 'json' };
import trade from './catalog/giao-dich.json' with { type: 'json' };
import renown from './catalog/danh-vong.json' with { type: 'json' };
import journey from './catalog/lich-luyen.json' with { type: 'json' };
import personality from './catalog/tinh-cach.json' with { type: 'json' };
import roots from './catalog/linh-can.json' with { type: 'json' };
import physiques from './catalog/the-chat.json' with { type: 'json' };
import attributes from './catalog/thuoc-tinh.json' with { type: 'json' };
import gear from './catalog/trang-bi.json' with { type: 'json' };
import world from './catalog/the-gioi.json' with { type: 'json' };
import weapons from './catalog/vu-khi.json' with { type: 'json' };
import flyingSwords from './catalog/phi-kiem.json' with { type: 'json' };
import items from './catalog/vat-pham.json' with { type: 'json' };

// Mọi con số có thể chỉnh của bot. Phần tu tiên nằm trong các file JSON ở src/catalog, mỗi file có mục `chuThich` giải thích.
export const config = {
  // Linh khí nhận được, trước khi nhân với tốc độ tu luyện.
  message: { minQi: 750, maxQi: 1250, cooldownMs: 60_000 },
  // Treo một mình hoặc tắt tiếng vẫn được linh khí cả ngày nhưng chỉ bằng `idleRate`.
  voice: { qiPerMinute: 500, minPeople: 2, idleRate: 0.5 },
  // Linh khí từ tin nhắn và voice nhân thêm bấy nhiêu lần sau mỗi cảnh giới, ngoài tốc độ tu luyện.
  activity: { realmQi: 1.3 },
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
  realm: realms.settings,
  breakthrough: realms.breakthrough,
  stats: attributes.settings,
  pillsPerDay: items.settings.pillsPerDay,
  maxBuffMs: items.settings.maxBuffMs,
  alchemy: alchemy.settings,
  forge: forge.settings,
  weapon: weapons.settings,
  flyingSword: flyingSwords.settings,
  trade: trade.settings,
  combat: battle.settings,
  technique: techniques.settings,
  skill: skills.settings,
  power: powers.settings,
  root: roots.settings,
  physique: physiques.settings,
  fortune: fortunes.fortune,
  gear: gear.settings,
  journey: journey.settings,
  pk: battle.pk,
  renown: renown.renown.gain,
  mind: renown.mind.gain,
  find: fortunes.find,
  world: fortunes.world,
  worldLevel: world.settings,
  drop: fortunes.drop,
  secretRealm: fortunes.secretRealm,
  raid: fortunes.raid,
  cave: fortunes.cave,
  legacy: fortunes.legacy,
  body: fortunes.body,
  trial: fortunes.trial,
  mentor: fortunes.mentor,
  masters: fortunes.masters,
  personality: personality.settings,
  woe: fortunes.woe,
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
    temperature: 0.6, // cao hơn thì nói tự nhiên hơn nhưng dễ đoán bừa
    maxQuestion: 1000,
    timeoutMs: 45_000,
    draftMs: 10 * 60_000,
    memoryMs: 15 * 60_000,
    memoryTurns: 5,
  },
  blackjack: { minBet: 10, maxBet: 1_000_000, timeoutMs: 120_000 },
  tieRefund: 0.5, // phần cược được trả lại khi hòa, từ 0 đến 1
  table: { maxPlayers: 6, timeoutMs: 120_000 },
  duel: { timeoutMs: 120_000 },
  prediction: { maxOpen: 5, maxOptions: 10, maxReward: 1_000_000, maxDurationMs: 30 * 86_400_000 },
  historySize: 15,
  // Nhật ký Thiên Đạo: số dòng giữ lại cho mỗi máy chủ và số dòng mỗi trang.
  chronicle: { size: 500, page: 15 },
  topSize: 10,
};
