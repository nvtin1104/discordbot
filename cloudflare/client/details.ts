import { fmtNum, esc, nameOf, iconFor, img, bar } from "./game.ts";
import type { Game, SocialTab, View } from "./game.ts";

const BONUS_LABELS: Record<string, string> = {
	hp: "HP",
	attack: "Công",
	defense: "Thủ",
	crit: "Chí mạng",
	haste: "Tốc đánh",
	speed: "Tốc tu",
	dodge: "Né đòn",
	guard: "Giảm thương",
	energy: "Linh lực",
	maxWill: "Tinh lực",
	journeyCost: "Giảm tinh lực",
	willRegen: "Hồi tinh lực",
};

const fmtPct = (v: number): string =>
	`${(v * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

function fmtRemaining(ms: number): string {
	if (ms <= 0) {
		return "Đã xong";
	}
	const mins = Math.ceil(ms / 60_000);
	if (mins < 60) {
		return `${mins}p`;
	}
	const hours = Math.floor(mins / 60);
	const rem = mins % 60;
	return rem ? `${hours}g ${rem}p` : `${hours}g`;
}

function fmtRelative(at: number, now: number): string {
	const diffMin = Math.max(0, Math.round((now - at) / 60_000));
	if (diffMin < 1) {
		return "Vừa xong";
	}
	if (diffMin < 60) {
		return `${diffMin}p trước`;
	}
	const hours = Math.floor(diffMin / 60);
	if (hours < 24) {
		return `${hours}g trước`;
	}
	return `${Math.floor(hours / 24)}n trước`;
}

export function charStats(state: Game, busy: boolean): string {
	const c = state.cultivator;
	return `
		<div class="kv-grid">
			<div class="kv-row"><span>Cảnh giới</span><strong>${esc(c.realmFullName)}</strong></div>
			<div class="kv-row"><span>Linh căn</span><strong>${nameOf(c.root.label)} · ${esc(c.root.gradeName)}</strong></div>
			<div class="kv-row"><span>Thể chất</span><strong>${nameOf(c.physique.label)}</strong></div>
			<div class="kv-row"><span>Tâm tính</span><strong>${esc(c.mind.text)}</strong></div>
			<div class="kv-row"><span>Danh vọng</span><strong>${esc(c.renown.text)}</strong></div>
			<div class="kv-row"><span>Tốc độ tu</span><strong>${fmtPct(c.speed.total)}</strong></div>
		</div>

		<div class="section-head">
			<h4>Chiến đấu</h4>
			<span>Linh khí ${fmtNum(c.currentQi)} / ${fmtNum(c.neededQi)}</span>
		</div>
		<div class="stat-strip">
			<div class="mini-stat"><span>HP</span><b>${fmtNum(c.combat.hp)}</b></div>
			<div class="mini-stat"><span>Công</span><b>${fmtNum(c.combat.attack)}</b></div>
			<div class="mini-stat"><span>Thủ</span><b>${fmtNum(c.combat.defense)}</b></div>
			<div class="mini-stat"><span>Chí mạng</span><b>${fmtPct(c.combat.crit)}</b></div>
			<div class="mini-stat"><span>Tốc đánh</span><b>${fmtNum(c.combat.haste)}</b></div>
			<div class="mini-stat"><span>Linh lực</span><b>${fmtNum(c.combat.energy)}</b></div>
			<div class="mini-stat"><span>Né đòn</span><b>${fmtPct(c.combat.dodge)}</b></div>
			<div class="mini-stat"><span>Giảm thương</span><b>${fmtPct(c.combat.guard)}</b></div>
		</div>

		<div class="section-head">
			<h4>Chỉ số phụ</h4>
			<span>Tiềm năng: <b>${fmtNum(c.potential)}</b></span>
		</div>
		<div class="attr-compact-grid">
			${c.attributes
				.map(
					(attr) => `
				<div class="attr-compact">
					<div class="attr-compact-top">
						<div>
							<strong>${esc(attr.name)}</strong>
							<small>${esc(attr.rankName)} · ${fmtNum(attr.points)}${attr.next !== null ? `/${fmtNum(attr.next)}` : ""}</small>
						</div>
						${
							attr.key !== "ngo_tinh"
								? `<button type="button" class="btn-plus" data-action="raise_stat" data-stat="${esc(attr.key)}" ${!attr.canRaise || busy ? "disabled" : ""}>+1</button>`
								: `<span class="tag-muted">Cơ duyên</span>`
						}
					</div>
					${bar(attr.progress, attr.name, "thin")}
				</div>`,
				)
				.join("")}
		</div>
		${
			c.buffs.length || c.debuffs.length
				? `<div class="chip-row">
						${c.buffs.map((b) => `<span class="chip jade">${nameOf(b.label)} · ${fmtRemaining(b.remainingMs)}</span>`).join("")}
						${c.debuffs.map((d) => `<span class="chip crimson">${esc(d.name)}</span>`).join("")}
					</div>`
				: ""
		}
	`;
}

export function charGear(state: Game, v: View): string {
	const c = state.cultivator;
	const active = c.equipmentSlots.find((s) => s.slot === v.slot) ?? c.equipmentSlots[0];
	const eq = active.equipped;
	const bonusText = eq
		? Object.entries(eq.bonuses)
				.filter(([, val]) => Number(val) > 0)
				.map(
					([k, val]) =>
						`${BONUS_LABELS[k] ?? k} +${Number(val).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`,
				)
				.join(" · ")
		: "";

	return `
		<div class="slot-grid">
			${c.equipmentSlots
				.map((slot) => {
					const item = slot.equipped;
					return `<button class="slot-tile ${!item ? "empty" : ""} ${item ? `grade-${item.grade}` : ""}" data-slot="${esc(slot.slot)}" aria-pressed="${slot.slot === active.slot}" title="${esc(slot.name)}">
						${iconFor(state, slot)}
						<span>${esc(slot.name)}</span>
						${item?.broken ? '<b class="broken">!</b>' : ""}
					</button>`;
				})
				.join("")}
		</div>
		<div class="gear-focus">
			<div class="gear-focus-head">
				${iconFor(state, active, "focus-icon")}
				<div>
					<strong>${eq ? nameOf(eq.name) : esc(active.name)}</strong>
					<small>${eq ? `${nameOf(eq.gradeName)}${eq.unique ? " · Độc bản" : ""} · Ô cấp ${active.slotLevel}` : `Chưa trang bị · Ô cấp ${active.slotLevel}`}</small>
				</div>
			</div>
			${
				eq
					? `<div class="gear-focus-meta">
							${bonusText ? `<div class="bonus-line">${esc(bonusText)}</div>` : ""}
							${eq.hiddenStat ? `<div class="hidden-line">${esc(eq.hiddenStat.name)}: ${esc(eq.hiddenStat.note)}</div>` : ""}
							<div class="dur-line">${eq.broken ? "Đã hỏng" : "Độ bền"} ${eq.durability}/${eq.maxDurability}</div>
						</div>`
					: `<small class="muted-note">Dùng /trangbi hoặc /luyenkhi trên Discord để trang bị.</small>`
			}
		</div>
	`;
}

export function charSkills(state: Game): string {
	const c = state.cultivator;
	const t = c.technique;
	return `
		<div class="tech-card">
			${img(t.elementIcon, "tech-icon")}
			<div class="tech-meta">
				<div class="tech-top">
					<strong>${esc(t.name)}</strong>
					<span class="tag-gold">${esc(t.gradeName)} · C${t.level}/${t.maxLevel}</span>
				</div>
				${bar(t.progress, t.name, "thin")}
				<small>Hợp hệ ×${t.fit.toLocaleString("vi-VN")}</small>
			</div>
		</div>

		<div class="section-head">
			<h4>Kỹ năng</h4>
			<span>${c.skills.length} đã lắp</span>
		</div>
		<div class="compact-list">
			${
				c.skills.length
					? c.skills
							.map(
								(s) => `<div class="compact-row">
									<span class="row-icon">${img(s.elementIcon)}<strong>${esc(s.name)}</strong></span>
									<span class="tag-muted">Cấp ${s.level}</span>
								</div>`,
							)
							.join("")
					: `<div class="compact-row muted-note">Chưa lắp kỹ năng nào.</div>`
			}
		</div>

		${
			c.powers.length
				? `<div class="section-head"><h4>Thần thông</h4></div>
					<div class="chip-row">
						${c.powers.map((p) => `<span class="chip gold">${esc(p.label)}</span>`).join("")}
					</div>`
				: ""
		}
	`;
}

export function charBag(state: Game): string {
	const c = state.cultivator;
	return `
		<div class="section-head">
			<h4>Hành trang</h4>
			<span>${fmtNum(c.bag.used)} / ${fmtNum(c.bag.capacity)} ô</span>
		</div>
		${
			c.furnace
				? `<div class="furnace-bar">
						<span>Lò ${esc(c.furnace.kindLabel)}: <strong>${nameOf(c.furnace.recipeName)}</strong> ×${c.furnace.count}</span>
						<b>${c.furnace.ready ? "Hoàn tất" : fmtRemaining(c.furnace.remainingMs)}</b>
					</div>`
				: ""
		}
		<div class="compact-list bag-list">
			${
				c.bag.items.length
					? c.bag.items
							.map(
								(item) => `<div class="compact-row">
									<div class="item-col">
										<strong>${esc(item.name)}</strong>
										${item.note ? `<small>${esc(item.note)}</small>` : ""}
									</div>
									<span class="tag-gold">×${fmtNum(item.count)}</span>
								</div>`,
							)
							.join("")
					: `<div class="compact-row muted-note">Túi đồ đang trống.</div>`
			}
		</div>
	`;
}

const hearts = (level: number) =>
	Array.from({ length: 5 }, (_, i) => `<i class="heart ${i < level ? "lit" : ""}">♥</i>`).join("");

export function socialHub(
	state: Game,
	tab: SocialTab,
	activeNpcId: string,
	chronicleScope: "all" | "mine",
): string {
	const tabs: Array<[SocialTab, string]> = [
		["npcs", "Đạo hữu"],
		["chronicle", "Thiên Đạo"],
		["rank", "Xếp hạng"],
	];
	let content: string;

	if (tab === "npcs") {
		const npcs = state.npcs;
		const active = npcs.find((n) => String(n.id) === activeNpcId) ?? npcs[0];
		content =
			npcs.length && active
				? `
				<div class="npc-strip" role="listbox" aria-label="Danh sách đạo hữu">
					${npcs
						.map(
							(
								n,
							) => `<button class="npc-chip" data-npc-select="${n.id}" aria-selected="${n.id === active.id}">
								${img(n.raceIcon)}
								<span>${esc(n.name)}</span>
							</button>`,
						)
						.join("")}
				</div>
				<div class="npc-stage">
					<div class="npc-profile-left">
						<div class="npc-emblem">${img(active.raceIcon)}</div>
						<div class="npc-hearts" title="Hảo cảm">${hearts(active.bondLevel)}</div>
						<span class="tag-gold">${nameOf(active.bondText)}</span>
					</div>
					<div class="npc-profile-right">
						<div class="kv-grid">
							<div class="kv-row"><span>Tên</span><strong>${esc(active.name)}</strong></div>
							<div class="kv-row"><span>Chủng tộc</span><strong>${esc(active.raceName)}</strong></div>
							<div class="kv-row"><span>Giới tính</span><strong>${esc(active.gender)}</strong></div>
							<div class="kv-row"><span>Cảnh giới</span><strong>${esc(active.realmName)}</strong></div>
							<div class="kv-row"><span>Chiến lực</span><strong>${fmtNum(active.power)}</strong></div>
							<div class="kv-row"><span>Tính cách</span><strong>${esc(active.personality)}</strong></div>
						</div>
						<p class="npc-last">${esc(active.last)}</p>
						<div class="chip-row">
							<span class="chip jade">Thiện cảm ${active.affection}</span>
							<span class="chip gold">Nhân duyên ${active.karma}</span>
							${active.grudge > 0 ? `<span class="chip crimson">Ân oán ${active.grudge}</span>` : ""}
						</div>
					</div>
				</div>
			`
				: `<div class="empty-box"><p>Chưa có đạo hữu nào trong vùng.</p></div>`;
	} else if (tab === "chronicle") {
		const entries = chronicleScope === "all" ? state.chronicle.all : state.chronicle.mine;
		content = `
			<div class="section-head">
				<h4>Nhật ký Thiên Đạo</h4>
				<div class="seg-toggle">
					<button type="button" data-chronicle="all" aria-pressed="${chronicleScope === "all"}">Toàn giới</button>
					<button type="button" data-chronicle="mine" aria-pressed="${chronicleScope === "mine"}">Cá nhân</button>
				</div>
			</div>
			<div class="compact-list">
				${
					entries.length
						? entries
								.map(
									(row) => `<div class="chronicle-row">
										<div>${nameOf(row.text)}</div>
										<small>${esc(row.userName)} · ${fmtRelative(row.at, state.now)}</small>
									</div>`,
								)
								.join("")
						: `<div class="compact-row muted-note">Chưa có ghi chép nào.</div>`
				}
			</div>
		`;
	} else {
		content = `
			<div class="rank-grid">
				<div>
					<div class="section-head"><h4>Top Cảnh Giới</h4></div>
					<div class="compact-list">
						${state.leaderboard.cultivators
							.map(
								(row) => `<div class="compact-row ${row.isSelf ? "self" : ""}">
									<span><b>#${row.rank}</b> ${esc(row.name)}</span>
									<small>${esc(row.realmName)}</small>
								</div>`,
							)
							.join("")}
					</div>
				</div>
				<div>
					<div class="section-head"><h4>Top Linh Thạch</h4></div>
					<div class="compact-list">
						${state.leaderboard.points
							.map(
								(row) => `<div class="compact-row ${row.isSelf ? "self" : ""}">
									<span><b>#${row.rank}</b> ${esc(row.name)}</span>
									<span class="tag-gold">${fmtNum(row.points)}</span>
								</div>`,
							)
							.join("")}
					</div>
				</div>
			</div>
		`;
	}

	return `<div class="bh-modal bh-social">
		<aside class="bh-rail" role="tablist" aria-label="Mục Thiên Đạo">
			${tabs.map(([id, label]) => `<button role="tab" class="bh-tab" data-social-tab="${id}" aria-selected="${tab === id}">${esc(label)}</button>`).join("")}
		</aside>
		<section class="bh-body">${content}</section>
	</div>`;
}
