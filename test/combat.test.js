import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { oddsText } from '../src/features/combat.js';
import { openStore } from '../src/node/db.js';
import { fight, fighter } from '../src/rules/combat.js';
import { ITEMS } from '../src/rules/items.js';
import { SKILLS, isPassive, skillAt } from '../src/rules/skills.js';
import { DAY, G, NOW, U, make } from './helpers.js';

test('thần thông bị động có tác dụng trong trận', () => {
  const body = { hp: 1000, attack: 100, defense: 50, crit: 0, haste: 100 };
  const run = (mine, theirs = {}, other = {}) => fight({ ...body, powers: mine }, { ...body, ...other, powers: theirs }, () => 0.5);
  const plain = run({}).log[0].damage;
  assert.ok(run({ pierce: 0.2 }).log[0].damage > plain);
  assert.equal(run({}, { ward: 0.5 }).log[0].left[1], 1000); // khiên đỡ hết đòn đầu
  assert.equal(run({}, { reflect: 0.1 }).log[0].reflected, Math.round(plain * 0.1));
  assert.ok(run({ lifesteal: 0.2 }).log.some(({ healed }) => healed > 0));
  assert.ok(run({ execute: 0.5 }).log.some(({ side, damage }) => side === 0 && damage > plain));
  const weak = run({}, { revive: 0.3 }, { hp: 50 });
  assert.equal(weak.log.filter(({ revived }) => revived).length, 1);
  assert.equal(weak.log.find(({ revived }) => revived).revived, 15);
  assert.equal(weak.win, true);
});

test('linh lực: cạn thì tự dùng đan, hết đan thì chỉ đánh thường', () => {
  const body = { hp: 1e6, attack: 100, defense: 50, crit: 0, haste: 100 };
  const caster = { ...body, energy: 50, skills: [{ name: 'Lớn', power: 2, cooldown: 1, cost: 45 }, { name: 'Nhỏ', power: 1.5, cooldown: 1, cost: 20 }] };
  const mine = (log) => log.filter(({ side }) => side === 0);
  const bare = fight(caster, body, () => 0.5);
  const turns = mine(bare.log);
  assert.equal(turns[0].skill, 'Lớn');
  assert.ok(turns[1].skill === null && turns[1].tired);
  assert.ok(turns.some(({ skill }) => skill === 'Nhỏ')); // hồi dần, kỹ năng rẻ tung lại trước
  assert.ok(turns.every(({ energy }) => energy[0] >= 0 && energy[0] <= 50));
  assert.deepEqual(bare.used, [[], []]);
  const fed = fight({ ...caster, pills: [{ item: 'hoi_linh_p2', energy: 60 }, { item: 'hoi_linh', energy: 60 }] }, body, () => 0.5);
  assert.deepEqual(fed.used, [['hoi_linh_p2', 'hoi_linh'], []]);
  assert.deepEqual(mine(fed.log).slice(1, 3).map(({ pill, skill }) => [pill, skill]), [['hoi_linh_p2', 'Lớn'], ['hoi_linh', 'Lớn']]);
  assert.ok(mine(fed.log)[3].tired);
  assert.equal(fight({ ...body, energy: 10, pills: [{ item: 'hoi_linh', energy: 60 }] }, body, () => 0.5).used[0].length, 0); // không có kỹ năng thì không phí đan
});

test('né đòn tránh sát thương và hiệu ứng, giảm thương bớt sát thương', () => {
  const body = { hp: 10_000, attack: 100, defense: 50, crit: 0 };
  const skills = [{ name: 'Thử', power: 1, cooldown: 1, burn: 0.1, slow: 0.2 }];
  const [first] = fight({ ...body, skills }, { ...body, dodge: 1 }, () => 0.5).log;
  assert.deepEqual([first.dodged, first.damage, first.burn, first.slow, first.left[1]], [true, 0, false, 0, 10_000]);
  const plain = fight(body, body, () => 0.5).log[0].damage;
  assert.equal(fight(body, { ...body, guard: 0.3 }, () => 0.5).log[0].damage, Math.round((100 * 100 * 0.7) / 150));
  assert.ok(plain > 60);
  const { store } = make();
  const person = store.getCultivator(G, U);
  const lucky = fighter({ ...person, khi_van: 999, can_cot: 999 }, NOW);
  assert.deepEqual([lucky.dodge, lucky.guard], [config.combat.maxDodge, config.combat.maxDamageGuard]);
});

test('tỉ thí trừ đúng số Hồi Linh Đan đã dùng, tối đa mỗi trận', () => {
  const { store } = make();
  store.adjust(G, 'a', 10_000);
  store.buyTechnique(G, 'a', 'tu_linh_quyet');
  assert.equal(store.buy(G, 'a', 'hoi_linh', 10), 'ok');
  const count = () => store.bag(G, 'a').find(({ item }) => item === 'hoi_linh')?.count ?? 0;
  for (let i = 0; i < 20; i += 1) {
    const before = count();
    const { used, first } = store.spar(G, 'a', 'b', NOW + i * DAY);
    assert.equal(first.pills.length, Math.min(before, config.combat.maxPills));
    assert.ok(used[0].length <= first.pills.length);
    assert.equal(count(), before - used[0].length);
  }
});

test('độ khó yêu thú: thường dễ, tinh anh ngang sức, boss khó', () => {
  const rate = (kind) => {
    const store = openStore(':memory:');
    const { lure } = config.journey.kinds[kind];
    let wins = 0;
    for (let i = 0; i < 800; i += 1) {
      store.adjust(G, `u${i}`, ITEMS[lure].price);
      store.buy(G, `u${i}`, lure, 1);
      store.loadLure(G, `u${i}`, lure);
      wins += store.roam(G, `u${i}`, NOW).win ? 1 : 0;
    }
    return wins / 800;
  };
  const [normal, elite, boss] = ['thuong', 'tinhanh', 'boss'].map(rate);
  assert.ok(normal > 0.95 && elite > 0.25 && elite < 0.8 && boss < 0.1, JSON.stringify({ normal, elite, boss }));
  const strong = { hp: 5000, attack: 500, defense: 400, crit: 0 };
  assert.equal(fight(strong, { hp: 500, attack: 60, defense: 40, crit: 0 }, () => 0.9).win, true);
});

test('tỉ thí: chỉ người được mời nhận, mỗi cặp tính một trận mỗi ngày', async () => {
  const { store, run, press, sent } = make();
  const invite = async (from, to) => /pk:yes:([\w:]+)/.exec(await run(from, 'tithi', { doithu: to }))[1];
  assert.match(await run('a', 'tithi', { doithu: 'a' }), /thành viên khác/);
  const id = await invite('a', 'b');
  assert.match(await press('c', `pk:yes:${id}`), /không dành cho bạn/);
  assert.match(await press('a', `pk:yes:${id}`), /không dành cho bạn/);
  await press('b', `pk:yes:${id}`);
  await new Promise((resolve) => void setTimeout(resolve, 20)); // trận đấu chiếu nền
  const shown = sent.filter(({ method }) => method === 'PATCH').map(({ body }) => body);
  assert.ok(shown.length >= 2 && shown.length <= config.pk.frames + 1);
  const turns = shown.join('').match(/\*\*(\d+)\.\*\*/g).map((text) => Number(/\d+/.exec(text)[0]));
  assert.deepEqual(turns, turns.map((_, index) => index + 1)); // đủ mọi lượt, đúng thứ tự
  assert.match(shown.at(-1), /chiến thắng.*3 danh vọng/);
  assert.ok(shown.slice(0, -1).every((body) => !body.includes('chiến thắng')));
  const winner = store.getCultivator(G, 'a').pk_wins ? 'a' : 'b';
  assert.match(shown.at(-1), new RegExp(`<@${winner}> chiến thắng`));
  assert.match(await press('b', `pk:yes:${id}`), /vừa tỉ thí xong/);
  const scores = () => ['a', 'b'].map((user) => store.getCultivator(G, user).danh_vong).sort();
  assert.deepEqual(scores(), [1, 3]);
  assert.deepEqual(['a', 'b'].map((user) => store.getCultivator(G, user).tam_tinh).sort(), [1, 3]);
  assert.equal(store.spar(G, 'b', 'a', Date.now() + config.pk.waitMs).counted, false); // đổi chiều vẫn là một cặp
  assert.deepEqual(scores(), [1, 3]);
  assert.equal(store.spar(G, 'a', 'b', Date.now() + 2 * DAY).counted, true);
  assert.match(await press('b', `pk:no:${await invite('a', 'b')}`), /đã từ chối/);
  assert.match(await press('b', 'pk:yes:a:b:1'), /hết hạn/);
});

test('tỉ thí: không thưởng linh thạch, chỉ tăng thuần thục; đặt cược thì người thắng lấy hết', async () => {
  const { store, run, press } = make();
  const points = () => ['a', 'b'].map((user) => store.getMember(G, user).points);
  const exp = () => ['a', 'b'].map((user) => store.getCultivator(G, user).technique_exp).sort((x, y) => x - y);
  store.spar(G, 'a', 'b', NOW);
  assert.deepEqual(points(), [0, 0]);
  assert.deepEqual(exp(), [config.pk.loseExp, config.pk.winExp]);

  // Người mời thiếu linh thạch, rồi người nhận thiếu: không ai mất gì.
  assert.match(await run('a', 'tithi', { doithu: 'b', cuoc: 100 }), /không đủ/);
  store.adjust(G, 'a', 150);
  const text = await run('a', 'tithi', { doithu: 'b', cuoc: 100 });
  assert.match(text, /Mỗi bên cược \*\*100 linh thạch/);
  assert.match(text, /Tỉ lệ thắng ước tính: <@a> \*\*khoảng \d+%\*\*, <@b> \*\*khoảng \d+%/);
  assert.doesNotMatch(await run('a', 'tithi', { doithu: 'b' }), /Tỉ lệ thắng/);
  const [, id] = /pk:yes:([\w:]+)/.exec(text);
  assert.match(await press('b', `pk:yes:${id}`), /<@b> không đủ/);
  assert.deepEqual(points(), [150, 0]);
  store.adjust(G, 'b', 100);
  const winsBefore = store.getCultivator(G, 'a').pk_wins;
  await press('b', `pk:yes:${id}`);
  const won = store.getCultivator(G, 'a').pk_wins > winsBefore;
  assert.deepEqual(points(), won ? [250, 0] : [50, 200]);

  // Cược vẫn tính khi trận đó không còn tăng điểm.
  const total = points();
  store.adjust(G, 'a', 10);
  store.adjust(G, 'b', 10);
  const again = store.spar(G, 'a', 'b', Date.now() + config.pk.waitMs, 10);
  assert.equal(again.counted, false);
  assert.deepEqual(points(), total.map((value, index) => value + 10 + (again.win === (index === 0) ? 10 : -10)));
});

test('tỉ thí: tỉ lệ thắng ước tính theo sức mạnh, không tốn đan', () => {
  const { store, ascend } = make();
  for (const user of ['a', 'b', 'manh']) store.idle(G, user, 1, NOW);
  ascend('manh', 3);
  store.adjust(G, 'a', 1000);
  store.buy(G, 'a', 'hoi_linh', 1);
  const bag = store.bag(G, 'a');
  const even = store.sparOdds(G, 'a', 'b', NOW);
  assert.ok(even > 0.25 && even < 0.85, String(even));
  assert.equal(store.sparOdds(G, 'manh', 'a', NOW), 1);
  assert.deepEqual(store.bag(G, 'a'), bag);
  assert.deepEqual([0, 0.02, 0.5, 0.74, 0.99, 1].map(oddsText), ['dưới 5%', 'dưới 5%', 'khoảng 50%', 'khoảng 75%', 'trên 95%', 'trên 95%']);
});

test('tỉ thí: mỗi người chỉ được thưởng vài trận mỗi ngày', () => {
  const { store } = make();
  const { perDay, waitMs } = config.pk;
  const stats = () => {
    const { danh_vong: fame, tam_tinh: mind } = store.getCultivator(G, U);
    return [fame, mind, store.getMember(G, U).points];
  };
  for (let i = 0; i < perDay; i += 1) assert.equal(store.spar(G, U, `ban${i}`, NOW + i * waitMs).paid[0], true);
  const before = stats();
  const extra = store.spar(G, U, 'moi', NOW + perDay * waitMs);
  assert.deepEqual([extra.counted, extra.paid], [true, [false, true]]); // đối thủ còn lượt thì vẫn được thưởng
  assert.deepEqual(stats(), before);
  assert.ok(store.getCultivator(G, 'moi').danh_vong > 0);
  assert.equal(store.spar(G, U, 'moi', NOW + DAY).paid[0], true);
});

test('khắc hệ gây thêm sát thương, kỹ năng tung ra theo hồi chiêu', () => {
  const body = { hp: 1000, attack: 60, defense: 40, crit: 0 };
  const hit = (from, to) => fight({ ...body, element: from }, { ...body, element: to }, () => 0.2).log[0].damage;
  assert.ok(hit('kim', 'moc') > hit('kim', 'hoa'));
  const { log } = fight({ ...body, skills: [{ name: 'Thử', power: 2, cooldown: 3 }] }, body, () => 0.2);
  const mine = log.filter(({ side }) => side === 0);
  assert.deepEqual(mine.slice(0, 6).map(({ skill }) => skill), [null, null, 'Thử', null, null, 'Thử']);
});

test('tốc đánh cho đúng tỉ lệ số đòn, cộng thêm có giới hạn', () => {
  const body = { hp: 1e6, attack: 1, defense: 1, crit: 0 };
  const { log } = fight({ ...body, haste: 120 }, body, () => 0.5);
  const count = (side) => log.filter((turn) => turn.side === side).length;
  assert.ok(Math.abs(count(0) / count(1) - 1.2) < 0.06, `${count(0)}/${count(1)}`);

  const { store } = make();
  const person = store.getCultivator(G, U);
  assert.equal(fighter(person, NOW).haste, 100);
  assert.equal(Math.round(fighter({ ...person, physique: 'loi_dinh' }, NOW).haste), 110);
  assert.ok(fighter({ ...person, passives: Array(40).fill('hoa_tam') }, NOW).haste <= 100 + config.combat.maxHaste);
});

test('hiệu ứng kỹ năng: xuyên thủ, hồi máu, khiên, làm chậm, thiêu đốt cộng dồn', () => {
  const body = { hp: 10_000, attack: 100, defense: 100, crit: 0 };
  const cast = (effect, other = body) => fight({ ...body, skills: [{ name: 'Thử', power: 1, cooldown: 1, ...effect }] }, other, () => 0.5).log;
  assert.ok(cast({ pierce: 0.5 })[0].damage > cast({})[0].damage);
  assert.ok(cast({ heal: 0.001 }).some(({ healed }) => healed === 10));
  const shielded = cast({ shield: 0.001 });
  assert.equal(shielded[1].left[0], 10_000 - (shielded[1].damage - 10));
  const turns = (log) => log.filter(({ side }) => side === 1).length;
  assert.ok(turns(cast({ slow: 0.5 })) < turns(cast({})));
  const burns = cast({ burn: 0.1 }).filter(({ side }) => side === 1).map(({ burned }) => burned);
  assert.deepEqual(burns.slice(0, 4), [10, 20, 30, 30]);
  const last = cast({ burn: 5 }, { ...body, hp: 200 }).at(-1);
  assert.deepEqual([last.damage, last.left[1]], [0, 0]);
});

test('cân bằng: mọi cặp hệ thắng nhau trong khoảng 40-60%', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const { store } = make();
  const person = store.getCultivator(G, U);
  const kits = Object.fromEntries(
    ['kim', 'moc', 'thuy', 'hoa', 'tho', null].map((element) => {
      const keys = Object.keys(SKILLS).filter((key) => SKILLS[key].element === element);
      const pickType = (type) => keys.filter((key) => SKILLS[key].type === type).at(-1);
      return [element ?? 'vo', { main: [pickType('main')], full: ['main', 'sub', 'ultimate'].map(pickType), passives: keys.filter(isPassive) }];
    }),
  );
  const build = (kit, full) => ({
    ...fighter({ ...person, passives: full ? kit.passives : [] }, NOW),
    element: null, // khắc hệ được đo riêng
    skills: (full ? kit.full : kit.main).map((key) => skillAt(key, 1)),
  });
  for (const full of [false, true]) {
    for (const [a, first] of Object.entries(kits)) {
      for (const [b, second] of Object.entries(kits)) {
        if (a >= b) continue;
        let wins = 0;
        for (let i = 0; i < 3000; i += 1) wins += Number(fight(build(first, full), build(second, full), random).win);
        const rate = wins / 3000;
        assert.ok(rate > 0.39 && rate < 0.61, `${a} - ${b} (${full ? 'đủ bộ' : 'chính'}): ${rate}`);
      }
    }
  }
});
