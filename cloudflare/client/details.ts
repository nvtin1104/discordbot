import {
	BONUS_LABELS,
	LEFT_SLOTS,
	RIGHT_SLOTS,
	fmtNum,
	esc,
	nameOf,
	img,
	bar,
	gearPieceIcon,
	portrait,
	renderEquipSlot,
	hasPreviewChanges,
} from "./game.ts";
import type { BagFilter, BagItem, BagSort, Game, LooseGear, SocialTab, View } from "./game.ts";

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

function foldVi(input: string): string {
	return input
		.toLowerCase()
		.normalize("NFD")
		.replaceAll(/[\u0300-\u036f]/g, "")
		.replaceAll("đ", "d");
}

function itemIconSrc(state: Game, item: BagItem): string {
	const it = state.assets.items;
	if (!it) {
		return state.assets.ui.book;
	}
	if (item.key === "huyen_thiet") {
		return it["huyen-thiet"];
	}
	if (item.category === "core") {
		return it.core;
	}
	if (item.category === "ore") {
		return it.ore;
	}
	if (item.category === "material") {
		return /thao|sam|chi|lien|hoa|qua/.test(item.key) ? it.herb : it.treasure;
	}
	if (item.category === "talisman") {
		return /tran/.test(item.key) ? it.formation : it.talisman;
	}
	if (item.category === "pill") {
		if (/hoi_luc|hoi_huyet|hoi_linh/.test(item.key)) {
			return it["pill-heal"];
		}
		if (/tu_linh|an_than|ngo_dao/.test(item.key)) {
			return it["pill-buff"];
		}
		if (/cuong_huyet|kim_than|huyen_bo|thiet_cot|tat_phong|ngung_giap/.test(item.key)) {
			return it["pill-battle"];
		}
		if (
			/truc_co|ket_kim|nguyen_anh|hoa_than|luyen_hu|hop_the|dai_thua|do_kiep|pha_chuong|ho_mach/.test(
				item.key,
			)
		) {
			return it["pill-break"];
		}
		if (item.isSpecial) {
			return it["pill-special"];
		}
		return it["pill-qi"];
	}
	return it.scroll;
}

function itemGradeClass(item: BagItem): string {
	if (item.grade !== null) {
		if (item.grade >= 8) {
			return "grade-4";
		}
		if (item.grade >= 6) {
			return "grade-3";
		}
		if (item.grade >= 4) {
			return "grade-2";
		}
		if (item.grade >= 2) {
			return "grade-1";
		}
		return "grade-0";
	}
	if (item.purity !== null) {
		return `grade-${Math.min(4, item.purity)}`;
	}
	return item.isSpecial ? "grade-3" : "grade-0";
}

export function charStats(state: Game): string {
	const c = state.cultivator;
	return `
		<div class="cultivation-card">
			${img(c.realmIcon, "realm-icon")}
			<div>
				<div class="section-head"><h4>${esc(c.realmTitle)} · Tầng ${c.tier}</h4><span>${Math.round(c.qiProgress * 100)}%</span></div>
				${bar(c.qiProgress, "Linh khí")}
				<small>${c.full ? "Viên mãn" : `Cần thêm ${fmtNum(Math.max(0, c.neededQi - c.currentQi))} linh khí`}</small>
			</div>
		</div>
		<div class="kv-grid">
			<div class="kv-row"><span>Linh căn</span><strong>${nameOf(c.root.label)}</strong></div>
			<div class="kv-row"><span>Thể chất</span><strong>${nameOf(c.physique.label)}</strong></div>
			<div class="kv-row"><span>Tâm tính</span><strong>${esc(c.mind.text)}</strong></div>
			<div class="kv-row"><span>Danh vọng</span><strong>${esc(c.renown.text)}</strong></div>
			<div class="kv-row"><span>Tốc độ tu</span><strong>${fmtPct(c.speed.total)}</strong></div>
			<div class="kv-row"><span>Linh khí</span><strong>${fmtNum(c.currentQi)} / ${fmtNum(c.neededQi)}</strong></div>
		</div>

		<div class="section-head">
			<h4>Chỉ số chiến đấu</h4>
			<span>Chiến lực ${fmtNum(c.combat.power)}</span>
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

export function charPotential(state: Game, busy: boolean): string {
	const c = state.cultivator;
	return `<div class="section-head">
			<h4>Chỉ số phụ</h4>
			<span>Tiềm năng: <strong>${fmtNum(c.potential)}</strong></span>
		</div>
		<div class="attr-compact-grid">
			${c.attributes
				.map((attr) => {
					const isInsight = attr.key === "ngo_tinh";
					const disabled = isInsight || !attr.canRaise || busy;
					const lockReason = isInsight
						? "Tăng qua cơ duyên"
						: c.potential <= 0
							? "Hết tiềm năng"
							: "";
					return `
				<div class="attr-compact parchment-card">
					<div class="attr-compact-top">
						<div>
							<strong>${esc(attr.name)}</strong>
							<small>Cấp ${attr.level} · ${esc(attr.rankName)}<br>${fmtNum(attr.points)}${attr.next !== null ? `/${fmtNum(attr.next)}` : ""}</small>
						</div>
						<div class="locked-wrap right">
							<button type="button" class="px-btn sm primary" data-action="raise_stat" data-stat="${esc(attr.key)}" ${disabled ? "disabled" : ""} title="${esc(lockReason || `Cộng +1 ${attr.name}`)}">+1</button>
							${lockReason ? `<small class="lock-reason">${esc(lockReason)}</small>` : ""}
						</div>
					</div>
					${bar(attr.progress, attr.name, "thin")}
					<small>${esc(attr.note)}</small>
					<div class="passives">
						${attr.buffs.map((b) => `<small>${esc(b)}</small>`).join("")}
						${attr.passives.map((passive) => `<div class="passive ${passive.unlocked ? "learned" : ""}"><b>${esc(passive.name)}</b><small>${passive.unlocked ? "" : `Mở ở ${passive.need} điểm · `}${esc(passive.text)}</small></div>`).join("")}
					</div>
				</div>`;
				})
				.join("")}
		</div>

	`;
}

export function charSkills(state: Game): string {
	const c = state.cultivator;
	const t = c.technique;
	return `
		<div class="tech-card parchment-card">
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
			<h4>Kỹ năng đang lắp</h4>
			<span>${c.skills.length} môn</span>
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
						${c.powers.map((p) => `<span class="chip gold">${nameOf(p.label)} · ${esc(p.text)}</span>`).join("")}
					</div>`
				: ""
		}
	`;
}

function renderComparison(state: Game, candidate: LooseGear): string {
	const currentSlot = state.cultivator.equipmentSlots.find((s) => s.slot === candidate.slot);
	const current = currentSlot?.equipped ?? null;
	const keys = new Set<string>([
		...Object.keys(candidate.bonuses ?? {}),
		...Object.keys(current?.bonuses ?? {}),
	]);
	const rows: Array<string> = [];

	if (candidate.capacityBonus > 0 || (current?.capacityBonus ?? 0) > 0) {
		const diff = candidate.capacityBonus - (current?.capacityBonus ?? 0);
		const cls = diff > 0 ? "diff-up" : diff < 0 ? "diff-down" : "diff-eq";
		rows.push(
			`<div class="compare-row"><span>Sức chứa</span><b>+${fmtNum(candidate.capacityBonus)}</b><span class="${cls}">${diff > 0 ? `+${fmtNum(diff)}` : diff < 0 ? fmtNum(diff) : "="}</span></div>`,
		);
	}

	for (const key of keys) {
		const nextVal = Number(candidate.bonuses[key] ?? 0);
		const prevVal = Number(current?.bonuses[key] ?? 0);
		if (nextVal === 0 && prevVal === 0) {
			continue;
		}
		const diff = Math.round((nextVal - prevVal) * 10) / 10;
		const cls = diff > 0 ? "diff-up" : diff < 0 ? "diff-down" : "diff-eq";
		const unit = key === "maxWill" ? "" : "%";
		const diffText =
			diff === 0
				? "="
				: `${diff > 0 ? "+" : ""}${diff.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}${unit}`;
		const valText =
			key === "maxWill"
				? `+${fmtNum(nextVal)}`
				: `${nextVal > 0 ? "+" : ""}${(Math.round(nextVal * 10) / 10).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
		rows.push(
			`<div class="compare-row"><span>${esc(BONUS_LABELS[key] ?? key)}</span><b>${esc(valText)}</b><span class="${cls}">${esc(diffText)}</span></div>`,
		);
	}

	return `<div class="compare-box">
		<div class="compare-head">So sánh với đang mặc (${current ? nameOf(current.name) : "Trống"})</div>
		${rows.length ? `<div class="compare-row compare-labels"><span>Chỉ số</span><span>Món mới</span><span>Thay đổi</span></div>${rows.join("")}` : `<small class="muted-note">Không thay đổi chỉ số.</small>`}
	</div>`;
}

type BagGridEntry =
	| {
			id: string;
			kind: "gear";
			gear: LooseGear;
			name: string;
			gradeRank: number;
			typeRank: number;
			countRank: number;
			matchesFilter: (f: BagFilter) => boolean;
	  }
	| {
			id: string;
			kind: "item";
			item: BagItem;
			name: string;
			gradeRank: number;
			typeRank: number;
			countRank: number;
			matchesFilter: (f: BagFilter) => boolean;
	  };

export function filteredBag(state: Game, v: View): Array<BagGridEntry> {
	const c = state.cultivator;
	const entries: Array<BagGridEntry> = [
		...c.looseGear.map((gear) => ({
			id: `gear:${gear.id}`,
			kind: "gear" as const,
			gear,
			name: gear.name,
			gradeRank: 100 + gear.grade * 10 + gear.level,
			typeRank: 1,
			countRank: 1,
			matchesFilter: (f: BagFilter) =>
				f === "all" || f === "gear" || (f === "special" && Boolean(gear.unique || gear.grade >= 3)),
		})),
		...c.bag.items.map((item) => ({
			id: `item:${item.key}`,
			kind: "item" as const,
			item,
			name: item.name,
			gradeRank: (item.grade ?? 0) * 5 + (item.purity ?? 0) * 4 + (item.isSpecial ? 40 : 0),
			typeRank:
				item.category === "pill"
					? 2
					: item.category === "material" || item.category === "ore"
						? 3
						: 4,
			countRank: item.count,
			matchesFilter: (f: BagFilter) => {
				if (f === "all") {
					return true;
				}
				if (f === "gear") {
					return false;
				}
				if (f === "pill") {
					return item.category === "pill";
				}
				if (f === "material") {
					return (
						item.category === "material" || item.category === "ore" || item.category === "core"
					);
				}
				return item.isSpecial || item.category === "talisman" || (item.grade ?? 0) >= 5;
			},
		})),
	];

	const q = foldVi(v.bagSearch.trim());
	const filtered = entries
		.filter((e) => e.matchesFilter(v.bagFilter) && (!q || foldVi(e.name).includes(q)))
		.sort((a, b) => {
			if (v.bagSort === "type") {
				return a.typeRank - b.typeRank || b.gradeRank - a.gradeRank;
			}
			if (v.bagSort === "count") {
				return b.countRank - a.countRank || b.gradeRank - a.gradeRank;
			}
			if (v.bagSort === "name") {
				return a.name.localeCompare(b.name, "vi");
			}
			return b.gradeRank - a.gradeRank || b.countRank - a.countRank;
		});

	return filtered;
}

export function bagInspector(state: Game, v: View, selectedEntry?: BagGridEntry): string {
	const c = state.cultivator;
	if (!selectedEntry) {
		return "";
	}
	if (selectedEntry.kind === "gear") {
		const g = selectedEntry.gear;
		return `<div class="bag-inspector parchment-card">
			<div class="slot-inspector-head">
				<div class="slot-inspector-title">
					${gearPieceIcon(state, g, "inspector-icon")}
					<div>
						<h3>${nameOf(g.name)}</h3>
						<small>${nameOf(g.gradeName)} · Ô ${esc(g.slotName ?? g.slot)} · Cần ${esc(g.realmNeedName)} · Kích thước ${g.size}</small>
					</div>
				</div>
				<span class="mode-badge">Bán: ${fmtNum(g.sellPrice)} LT</span>
			</div>
			<p class="dur-line">${g.broken ? "Đã hỏng" : "Độ bền"}: <strong>${g.durability}/${g.maxDurability}</strong>${g.hiddenStat ? ` · Ẩn: ${esc(g.hiddenStat.name)}` : ""}</p>
			${renderComparison(state, g)}
			<div class="slot-inspector-actions">
				<div class="locked-wrap">
					<button type="button" class="px-btn sm primary" data-action="wear_gear" data-gear-id="${g.id}" ${!g.canWear || v.busy ? "disabled" : ""}>Mặc</button>
					${g.wearBlockReason ? `<small class="lock-reason">${esc(g.wearBlockReason)}</small>` : ""}
				</div>
				<button type="button" class="px-btn sm" data-preview-gear="${esc(g.slot)}:${g.isAlt ? "alt" : "base"}">Thử ngoại hình</button>
				<button type="button" class="px-btn sm" data-confirm-sell-gear="${g.id}" ${v.busy ? "disabled" : ""}>Bán (${fmtNum(g.sellPrice)} LT)</button>
				<small class="gear-note">Mặc để nâng cấp và sửa. Phân giải bằng /luyenkhi.</small>
			</div>
		</div>`;
	} else {
		const it = selectedEntry.item;
		const totalSell = it.sellPrice * it.count;
		return `<div class="bag-inspector parchment-card">
			<div class="slot-inspector-head">
				<div class="slot-inspector-title">
					${img(itemIconSrc(state, it), "inspector-icon", it.name)}
					<div>
						<h3>${esc(it.name)} ×${fmtNum(it.count)}</h3>
						<small>${it.space > 0 ? `Chiếm ${it.space} ô` : "Không chiếm ô túi"}${it.isSpecial ? " · Vật phẩm đặc biệt" : ""}${it.category === "pill" ? ` · Hấp thu đan phẩm ${c.bag.pillRange.low}–${c.bag.pillRange.high}` : ""}</small>
					</div>
				</div>
				${it.canSell ? `<span class="mode-badge">Bán hết: ${fmtNum(totalSell)} LT</span>` : ""}
			</div>
			${it.note ? `<p class="bonus-line">${esc(it.note)}</p>` : ""}
			<div class="slot-inspector-actions">
				${
					it.isLure
						? `<div class="locked-wrap">
								<button type="button" class="px-btn sm primary" data-action="load_lure" data-item="${esc(it.key)}" ${!it.canLoadLure || v.busy ? "disabled" : ""}>Lắp vào ô đan</button>
								${it.loadLureBlockReason ? `<small class="lock-reason">${esc(it.loadLureBlockReason)}</small>` : ""}
							</div>`
						: it.usable
							? `<div class="locked-wrap">
								<button type="button" class="px-btn sm primary" data-action="use_item" data-item="${esc(it.key)}" ${!it.canUse || v.busy ? "disabled" : ""}>${it.category === "pill" ? "Dùng 1 viên" : "Sử dụng"}</button>
								${it.useBlockReason ? `<small class="lock-reason">${esc(it.useBlockReason)}</small>` : ""}
							</div>`
							: ""
				}
				<div class="locked-wrap">
					<button type="button" class="px-btn sm" data-confirm-sell-item="${esc(it.key)}" ${!it.canSell || v.busy ? "disabled" : ""}>
						Bán hết${it.canSell ? ` (${fmtNum(totalSell)} LT)` : ""}
					</button>
					${it.sellBlockReason ? `<small class="lock-reason">${esc(it.sellBlockReason)}</small>` : ""}
				</div>
				<button type="button" class="px-btn sm danger" data-confirm-discard-item="${esc(it.key)}" ${!it.canDiscard || v.busy ? "disabled" : ""}>Vứt hết (×${fmtNum(it.count)})</button>
			</div>
		</div>`;
	}
}

export function bagResults(state: Game, v: View): string {
	const filtered = filteredBag(state, v);
	const selectedEntry =
		filtered.find((e) => e.id === v.bagSelected) ?? (v.compact ? undefined : filtered[0]);

	return `<div class="bag-grid" data-drop-bag="1" role="group" aria-label="Lưới kho đồ">
	${
		filtered.length
			? filtered
					.map((entry) => {
						const isSel = selectedEntry?.id === entry.id;
						if (entry.kind === "gear") {
							const g = entry.gear;
							return `<button type="button" class="bag-tile grade-${g.grade} ${isSel ? "selected" : ""} ${!g.canWear ? "locked-gear" : ""}" data-bag-select="${esc(entry.id)}" draggable="true" data-drag-gear="${g.id}" data-drag-slot="${esc(g.slot)}" aria-pressed="${isSel}" title="${nameOf(g.name)} (${nameOf(g.gradeName)})">
								<span class="bag-tile-icon">${gearPieceIcon(state, g)}</span>
								<span class="bag-tile-name">${nameOf(g.name.replace(/\s*\+\d+$/, ""))}</span>
								${g.level > 0 ? `<b class="bag-qty">+${g.level}</b>` : ""}
								${g.broken ? `<b class="equip-broken">!</b>` : !g.canWear ? `<b class="bag-lock" title="${esc(g.wearBlockReason ?? "")}">${img(state.assets.ui.lock, "", "Khóa")}</b>` : ""}
							</button>`;
						}
						const it = entry.item;
						return `<button type="button" class="bag-tile ${itemGradeClass(it)} ${isSel ? "selected" : ""}" data-bag-select="${esc(entry.id)}" aria-pressed="${isSel}" title="${esc(it.name)} ×${fmtNum(it.count)}">
							<span class="bag-tile-icon">${img(itemIconSrc(state, it))}</span>
							<span class="bag-tile-name">${esc(it.name)}</span>
							<b class="bag-qty">×${fmtNum(it.count)}</b>
						</button>`;
					})
					.join("")
			: `<div class="empty-box bag-empty">${v.bagSearch || v.bagFilter !== "all" ? '<p>Không có món phù hợp.</p><button class="px-btn sm" type="button" data-clear-filter>Xóa bộ lọc</button>' : "<p>Túi đang trống.</p>"}</div>`
	}
</div>

${v.compact ? "" : bagInspector(state, v, selectedEntry)}`;
}

export function lureControls(state: Game, v: View) {
	const c = state.cultivator;
	return `<div class="lure-bar parchment-card">
				<div>
					<strong>Ô đan dụ yêu (Cấp ${c.lureSlot.slotLevel})</strong>
					<small>${c.lureSlot.count > 0 && c.lureSlot.label ? `${nameOf(c.lureSlot.label)} · ${c.lureSlot.count}/${c.lureSlot.capacity}` : `Trống · 0/${c.lureSlot.capacity}`}</small>
				</div>
				<div class="lure-actions">
					<button type="button" class="px-btn sm" data-action="take_off_gear" data-slot-target="dan" ${!c.lureSlot.canTakeOff || v.busy ? "disabled" : ""} title="${esc(c.lureSlot.takeOffBlockReason ?? "Tháo đan dụ yêu")}">Tháo</button>
					<button type="button" class="px-btn sm" data-action="repair_gear" ${!c.bag.canRepairAll || v.busy ? "disabled" : ""} title="${esc(c.bag.repairBlockReason ?? "Sửa hết trang bị đang mặc")}">Sửa hết${c.bag.repairAllCost > 0 ? ` (${fmtNum(c.bag.repairAllCost)} LT)` : ""}</button>
				</div>
			</div>`;
}

export function bagScreen(state: Game, v: View): string {
	const c = state.cultivator;
	const filterTabs: Array<[BagFilter, string]> = [
		["all", "Tất cả"],
		["gear", `Trang bị (${c.looseGear.length})`],
		["pill", "Đan dược"],
		["material", "Nguyên liệu"],
		["special", "Đặc biệt"],
	];
	const sortOptions: Array<[BagSort, string]> = [
		["grade", "Phẩm ↓"],
		["type", "Loại"],
		["count", "Số lượng ↓"],
		["name", "Tên A–Z"],
	];

	const capRatio = Math.min(1, c.bag.used / Math.max(1, c.bag.capacity));
	const capWarn = c.bag.used >= c.bag.capacity;

	return `<section class="bag-layout" data-equipment="${v.bagEquipment}">
		${
			v.narrow
				? `<div class="subtab-bar" role="tablist" aria-label="Hành trang">
			<button type="button" class="px-btn tab-btn" role="tab" data-bag-pane="items" aria-selected="${!v.bagEquipment}">Túi đồ</button>
			<button type="button" class="px-btn tab-btn" role="tab" data-bag-pane="gear" aria-selected="${v.bagEquipment}">Đang mặc</button>
		</div>`
				: ""
		}
		<div class="bag-equip-col wood-panel">
			<div class="bag-equip-head">
				<h3>Trang bị đang mặc</h3>
				${hasPreviewChanges(v) ? '<button type="button" class="px-btn sm" data-preview-reset>Khôi phục</button>' : `<small>${v.compact ? "Chạm ô để xem" : "Kéo thả hoặc chọn ô"}</small>`}
			</div>
			<div class="paperdoll-arena compact" style="--sanctum-bg:url('${esc(state.assets.art.sanctumBg)}')">
				<div class="equip-col left" aria-label="Ô trang bị trái">
					${LEFT_SLOTS.map((key) => renderEquipSlot(state, v, key, true)).join("")}
				</div>
				<div class="portrait-stage">
					${portrait(state, v)}
				</div>
				<div class="equip-col right" aria-label="Ô trang bị phải">
					${RIGHT_SLOTS.map((key) => renderEquipSlot(state, v, key, true)).join("")}
					<button type="button" class="equip-tile lure-tile" data-open="lure" aria-label="Đan dụ yêu ${c.lureSlot.count}/${c.lureSlot.capacity}" title="Đan dụ yêu · Sửa trang bị">
						<span class="equip-icon ${c.lureSlot.count ? "" : "dimmed"}">${img(state.assets.items["pill-special"])}</span>
						<span class="equip-name">Đan</span>
						<b class="equip-lv">${c.lureSlot.count}</b>
					</button>
				</div>
			</div>
			${lureControls(state, v)}
		</div>

		<div class="bag-main-col parchment-panel">
			<div class="bag-top-bar">
				<div class="bag-capacity ${capWarn ? "full" : ""}">
					<div class="hud-metric-top">
						<strong>Túi đồ</strong>
						<span>${fmtNum(c.bag.used)}/${fmtNum(c.bag.capacity)} ô · Huyền Thiết ${fmtNum(c.bag.ore)}</span>
					</div>
					${bar(capRatio, "Sức chứa túi")}
				</div>
				${
					c.furnace
						? `<div class="furnace-pill">${img(state.assets.ui.furnace, "", c.furnace.kindLabel)} <strong>${nameOf(c.furnace.recipeName)}</strong> (${c.furnace.ready ? "Xong" : fmtRemaining(c.furnace.remainingMs)})</div>`
						: ""
				}
			</div>

			<div class="bag-controls">
				<div class="filter-pills" role="group" aria-label="Lọc hành trang">
					${filterTabs
						.map(
							([key, label]) =>
								`<button type="button" class="mini-pill ${v.bagFilter === key ? "active" : ""}" data-bag-filter="${key}" aria-pressed="${v.bagFilter === key}">${esc(label)}</button>`,
						)
						.join("")}
				</div>
				<div class="bag-search-sort">
					<select class="px-select filter-picker" data-filter-picker aria-label="Lọc hành trang">
						${filterTabs.map(([key, label]) => `<option value="${key}" ${v.bagFilter === key ? "selected" : ""}>${esc(label)}</option>`).join("")}
					</select>
					<input type="search" class="px-input" data-bag-search value="${esc(v.bagSearch)}" placeholder="Tìm đồ…" aria-label="Tìm trong hành trang" />
					<select class="px-select" data-bag-sort aria-label="Sắp xếp hành trang">
						${sortOptions.map(([key, label]) => `<option value="${key}" ${v.bagSort === key ? "selected" : ""}>${esc(label)}</option>`).join("")}
					</select>
				</div>
			</div>

			<div class="bag-results">${bagResults(state, v)}</div>
		</div>
	</section>`;
}

const hearts = (level: number) =>
	Array.from({ length: 5 }, (_, i) => `<i class="heart ${i < level ? "lit" : ""}">♥</i>`).join("");

const portraitColumns: Record<string, number> = { nhan: 0, linh: 25, yeu: 50, ma: 75, co: 100 };
const npcLandscapes: Record<string, string> = {
	linh: "huyen-tuyen",
	yeu: "dai-dao",
	ma: "thien-ngoai",
	co: "bong-lai",
};

function companionPortrait(npc: Game["npcs"][number]) {
	const column = portraitColumns[npc.race] ?? 0;
	return `<span class="companion-portrait" aria-hidden="true" style="--portrait-x:${column}%;--portrait-y:${npc.gender === "Nữ" ? 0 : 100}%"></span>`;
}

export function heavenScreen(
	state: Game,
	tab: SocialTab,
	activeNpcId: string,
	chronicleScope: "all" | "mine",
): string {
	const tabs: Array<[SocialTab, string]> = [
		["npcs", "Đạo hữu"],
		["chronicle", "Nhật ký"],
		["rank", "Xếp hạng"],
	];
	let content: string;

	if (tab === "npcs") {
		const npcs = state.npcs;
		const active = npcs.find((n) => String(n.id) === activeNpcId) ?? npcs[0];
		content =
			npcs.length && active
				? `
				<select class="px-select npc-picker" data-npc-picker aria-label="Chọn đạo hữu">
					${npcs.map((n) => `<option value="${esc(String(n.id))}" ${n.id === active.id ? "selected" : ""}>${esc(n.name)} · ${esc(n.raceName)}</option>`).join("")}
				</select>
				<div class="npc-strip" role="group" aria-label="Danh sách đạo hữu">
					${npcs
						.map(
							(
								n,
							) => `<button type="button" class="npc-chip" data-npc-select="${n.id}" aria-pressed="${n.id === active.id}">
								${companionPortrait(n)}
								<span>${esc(n.name)}</span>
							</button>`,
						)
						.join("")}
				</div>
				<div class="npc-stage parchment-card">
					<div class="npc-profile-left">
						${img(state.assets.scenes[npcLandscapes[active.race] ?? "thanh-van"], "npc-landscape")}
						${companionPortrait(active)}
						<h3>${esc(active.name)}</h3>
						<div class="npc-hearts" title="Hảo cảm">${hearts(active.bondLevel)}</div>
					</div>
					<div class="npc-profile-right">
						<div class="kv-grid">
							<div class="kv-row"><span>Hảo cảm</span><strong>${nameOf(active.bondText)}</strong></div>
							<div class="kv-row"><span>Chủng tộc</span><strong>${esc(active.raceName)}</strong></div>
							<div class="kv-row"><span>Giới tính</span><strong>${esc(active.gender)}</strong></div>
							<div class="kv-row"><span>Cảnh giới</span><strong>${esc(active.realmName)}</strong></div>
							<div class="kv-row"><span>Chiến lực</span><strong>${fmtNum(active.power)}</strong></div>
							<div class="kv-row"><span>Tính cách</span><strong>${esc(active.personality)}</strong></div>
						</div>
						<p class="npc-last">${img(state.assets.ui.book)}<span>${esc(active.name)} ${esc(active.last)}</span></p>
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
					<button type="button" class="px-btn sm" data-chronicle="all" aria-pressed="${chronicleScope === "all"}">Toàn giới</button>
					<button type="button" class="px-btn sm" data-chronicle="mine" aria-pressed="${chronicleScope === "mine"}">Cá nhân</button>
				</div>
			</div>
			<div class="compact-list">
				${
					entries.length
						? entries
								.map(
									(row) => `<div class="chronicle-row">
										<div class="row-icon">${img(!row.userId ? state.assets.ui.world : /luyện đan|khai lò/i.test(row.text) ? state.assets.ui.furnace : state.assets.ui.book)}<span>${nameOf(row.text)}</span></div>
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
									<span class="rank-name"><b data-rank="${row.rank}">${row.rank}</b>${esc(row.name)}</span>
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
									<span class="rank-name"><b data-rank="${row.rank}">${row.rank}</b>${esc(row.name)}</span>
									<span class="tag-gold">${fmtNum(row.points)}</span>
								</div>`,
							)
							.join("")}
					</div>
				</div>
			</div>
		`;
	}

	return `<section class="screen-panel parchment-panel heaven-panel">
		<div class="subtab-bar" role="tablist" aria-label="Mục Thiên Đạo">
			${tabs.map(([id, label]) => `<button type="button" role="tab" class="px-btn tab-btn" data-social-tab="${id}" aria-selected="${tab === id}">${esc(label)}</button>`).join("")}
		</div>
		<div class="panel-scroll">${content}</div>
	</section>`;
}
