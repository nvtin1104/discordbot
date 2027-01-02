import type { demoSnapshot } from "../../src/features/activity.js";

export type Place = {
	id: string;
	region: string;
	item: string;
	title: string;
	description: string;
	x: number;
	y: number;
};
export type Vein = {
	item: string;
	itemLabel: string;
	level: number;
	name: string;
	unlocked: boolean;
	stock: number;
	count: number;
	canHarvest: boolean;
	harvested: boolean;
	icon: string;
	toolLabel: string;
	pillLabel: string;
};
export type Gate = {
	id: string;
	expiresAt: number;
	participants: number;
	joined: boolean;
	points: number;
	qi: number;
	allies: Array<string>;
	messageUrl: string | null;
};
export type UpgradeCost = { points: number; ore: number };
export type GearPiece = {
	id: number | null;
	slot: string;
	slotName?: string;
	icon?: string;
	name: string;
	model?: string | null;
	unique?: boolean;
	flying?: boolean;
	hiddenStat?: { name: string; note: string } | null;
	grade: number;
	gradeName: string;
	level: number;
	broken: boolean;
	durability: number;
	maxDurability: number;
	bonuses: Record<string, number>;
	capacityBonus: number;
	size: number;
	realmNeed: number;
	realmNeedName: string;
	sellPrice: number;
	repairCost: number;
	upgradeCost: UpgradeCost | null;
	isAlt: boolean;
};
export type LooseGear = GearPiece & {
	id: number;
	canWear: boolean;
	wearBlockReason: string | null;
};
export type Slot = {
	slot: string;
	name: string;
	slotLevel: number;
	slotUpgradeCost: UpgradeCost | null;
	canUpgradeSlot: boolean;
	upgradeSlotBlockReason: string | null;
	canUpgradeGear: boolean;
	upgradeGearBlockReason: string | null;
	canTakeOff: boolean;
	takeOffBlockReason: string | null;
	icon: string;
	equipped: GearPiece | null;
};
export type LureSlot = {
	slot: string;
	name: string;
	item: string | null;
	label: string | null;
	count: number;
	capacity: number;
	slotLevel: number;
	slotUpgradeCost: UpgradeCost | null;
	canUpgradeSlot: boolean;
	upgradeSlotBlockReason: string | null;
	canTakeOff: boolean;
	takeOffBlockReason: string | null;
};
export type BagItem = {
	key: string;
	name: string;
	emoji?: string;
	note: string;
	count: number;
	grade: number | null;
	purity: number | null;
	space: number;
	category: string;
	isSpecial: boolean;
	usable: boolean;
	canUse: boolean;
	useBlockReason: string | null;
	sellPrice: number;
	canSell: boolean;
	sellBlockReason: string | null;
	canDiscard: boolean;
	isLure: boolean;
	canLoadLure: boolean;
	loadLureBlockReason: string | null;
};
type Sample = ReturnType<typeof demoSnapshot>;
type Milestone = {
	level: number;
	name: string;
	qi: number;
	speed: number;
	current: boolean;
	reached: boolean;
	points: number;
	items: Array<{ count: number; name: string }>;
};
type Cultivator = Omit<
	Sample["cultivator"],
	"equipmentSlots" | "looseGear" | "lureSlot" | "debuffs" | "furnace" | "bag"
> & {
	equipmentSlots: Array<Slot>;
	looseGear: Array<LooseGear>;
	lureSlot: LureSlot;
	debuffs: Array<{ name: string; detail: string }>;
	furnace: Sample["cultivator"]["furnace"] | null;
	bag: {
		capacity: number;
		used: number;
		ore: number;
		repairAllCost: number;
		canRepairAll: boolean;
		repairBlockReason: string | null;
		pillRange: { low: number; high: number };
		items: Array<BagItem>;
	};
};
type World = Omit<
	Sample["world"],
	"harvest" | "omen" | "boost" | "levels" | "locations" | "veins" | "secretRealms"
> & {
	harvest: Omit<Sample["world"]["harvest"], "item" | "itemLabel"> & {
		item: string | null;
		itemLabel: string | null;
	};
	omen: Sample["world"]["omen"] | null;
	boost: Sample["world"]["boost"] | null;
	levels: Array<Milestone>;
	locations: Array<Place>;
	veins: Array<Vein>;
	secretRealms: Array<Gate>;
};
export type Game = Pick<Sample, "now" | "user" | "guild" | "npcs" | "leaderboard" | "chronicle"> & {
	mode: "demo" | "live";
	assets: Record<string, Record<string, string>>;
	world: World;
	cultivator: Cultivator;
};

export type MainTab = "cultivator" | "bag" | "map" | "secret" | "heaven";
export type CharSubTab = "gear" | "stats" | "potential" | "skills";
export type SocialTab = "npcs" | "chronicle" | "rank";
export type MotionMode = "animated" | "reduced";
export type PreviewMode = "base" | "alt" | "hidden";
export type AuraChoice = "auto" | "kim" | "moc" | "thuy" | "hoa" | "tho" | "vo" | "off";
export type BagFilter = "all" | "gear" | "pill" | "material" | "special";
export type BagSort = "grade" | "type" | "count" | "name";
export type ConfirmModal = {
	title: string;
	body: string;
	confirmLabel: string;
	danger: boolean;
	action: string;
	gearId?: number;
	item?: string;
	count?: number;
};

export type View = {
	tab: MainTab;
	narrow: boolean;
	compact: boolean;
	bagEquipment: boolean;
	zoom: number;
	charSub: CharSubTab;
	socialTab: SocialTab;
	slot: string;
	bagSelected: string;
	bagFilter: BagFilter;
	bagSort: BagSort;
	bagSearch: string;
	preview: Record<string, PreviewMode>;
	aura: AuraChoice;
	place: string;
	overlay: string;
	confirm: ConfirmModal | null;
	demoLevel: number;
	motion: MotionMode;
	sound: boolean;
	busy: boolean;
	now: number;
	offline: boolean;
};

export const LEFT_SLOTS = ["mu", "ao", "dai", "giay", "vu_khi"] as const;
export const RIGHT_SLOTS = ["phi_kiem", "ngoc", "nhan", "tui"] as const;
export const SHORT_SLOT_NAMES: Record<string, string> = {
	mu: "Mũ",
	ao: "Áo",
	dai: "Đai",
	giay: "Giày",
	vu_khi: "Vũ khí",
	phi_kiem: "Phi kiếm",
	ngoc: "Ngọc bội",
	nhan: "Nhẫn",
	tui: "Túi",
};
export const AURA_OPTIONS: Array<[AuraChoice, string]> = [
	["auto", "Công pháp"],
	["kim", "Kim"],
	["moc", "Mộc"],
	["thuy", "Thủy"],
	["hoa", "Hỏa"],
	["tho", "Thổ"],
	["vo", "Vô hệ"],
	["off", "Ẩn"],
];
export const BONUS_LABELS: Record<string, string> = {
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

export const fmtNum = (v: number) => Math.round(v).toLocaleString("vi-VN");
export const esc = (v: unknown) =>
	String(v ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
export const nameOf = (s: string) =>
	esc(
		s
			.replaceAll(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
			.replaceAll(/\(\s+/g, "(")
			.replaceAll(/\s{2,}/g, " ")
			.trim(),
	);
export const img = (src: string, cls = "", alt = "") =>
	`<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" draggable="false">`;
export const bar = (value: number, label: string, cls = "") =>
	`<div class="meter ${cls}" role="meter" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(value * 100)}"><i style="width:${Math.min(100, Math.max(0, value * 100))}%"></i></div>`;

export function formatBonusValue(key: string, val: number): string {
	const rounded = Math.round(val * 10) / 10;
	if (key === "maxWill") {
		return `${rounded > 0 ? "+" : ""}${fmtNum(rounded)} ${BONUS_LABELS[key] ?? key}`;
	}
	if (key === "journeyCost") {
		return `-${Math.abs(Math.round(val * 1000) / 10).toLocaleString("vi-VN")}% ${BONUS_LABELS[key] ?? key}`;
	}
	if (key === "willRegen") {
		return `${val > 0 ? "+" : ""}${(Math.round(val * 1000) / 10).toLocaleString("vi-VN")}% ${BONUS_LABELS[key] ?? key}`;
	}
	return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% ${BONUS_LABELS[key] ?? key}`;
}

const LAYER_ORDER = ["phi_kiem", "ao", "giay", "dai", "vu_khi", "mu", "tui", "ngoc", "nhan"];

const slotsOf = (s: Game) =>
	Object.fromEntries(s.cultivator.equipmentSlots.map((slot) => [slot.slot, slot]));

export const isAltEquipped = (slot: Slot) =>
	!!slot.equipped &&
	(slot.equipped.isAlt ||
		slot.equipped.grade >= 3 ||
		/ma_|huyet|xich_/.test(slot.equipped.model ?? ""));

export function effectiveAppearance(slot: Slot, v: View): PreviewMode {
	const override = v.preview[slot.slot];
	if (override) {
		return override;
	}
	if (!slot.equipped) {
		return "hidden";
	}
	return isAltEquipped(slot) ? "alt" : "base";
}

export function hasPreviewChanges(v: View): boolean {
	return Object.keys(v.preview).length > 0 || v.aura !== "auto";
}

export function nextPreviewMode(current: PreviewMode): PreviewMode {
	if (current === "base") {
		return "alt";
	}
	if (current === "alt") {
		return "hidden";
	}
	return "base";
}

export function previewLabel(mode: PreviewMode): string {
	if (mode === "alt") {
		return "Mẫu cao phẩm";
	}
	if (mode === "hidden") {
		return "Ẩn lớp";
	}
	return "Mẫu chuẩn";
}

// Khung cắt (x, y, cạnh) của lớp trang bị trên sprite 128 × 192.
// Dùng cùng hình với nhân vật để màu trong túi và khi mặc luôn khớp.
const GEAR_CROPS: Record<string, [number, number, number]> = {
	ao: [28, 89, 72],
	mu: [40, 6, 50],
	dai: [40, 100, 48],
	ngoc: [36, 124, 30],
	nhan: [81, 116, 14],
	tui: [69, 123, 24],
	vu_khi: [2, 73, 64],
};

export function iconFor(s: Game, slot: Slot, cls = "", forceMode?: PreviewMode) {
	const isAlt = forceMode ? forceMode === "alt" : isAltEquipped(slot);
	return gearPieceIcon(s, { slot: slot.slot, icon: slot.icon, isAlt }, cls);
}

export function gearPieceIcon(
	s: Game,
	piece: { slot: string; icon?: string; isAlt?: boolean },
	cls = "",
) {
	const baseIcon = piece.icon ?? s.assets.gear[piece.slot] ?? s.assets.gear.vu_khi;
	if (!piece.isAlt) {
		return img(baseIcon, cls);
	}
	if (piece.slot === "phi_kiem") {
		return img(s.assets.variant.kiem, cls);
	}
	if (piece.slot === "giay") {
		return img(s.assets.variant.giay, cls);
	}
	const crop = GEAR_CROPS[piece.slot];
	const layer = s.assets.alt[piece.slot];
	if (!crop || !layer) {
		return img(baseIcon, cls);
	}
	const [x, y, size] = crop;
	const tilt = piece.slot === "vu_khi" ? ' transform="rotate(66 34 105)"' : "";
	return `<svg class="gear-crop ${cls}" aria-hidden="true" viewBox="${x} ${y} ${size} ${size}"><image${tilt} width="128" height="192" href="${esc(layer)}"/></svg>`;
}

export function portrait(s: Game, v: View) {
	const slots = slotsOf(s);
	const a = s.assets;
	const bodyLayers = LAYER_ORDER.map((key) => {
		const slot = slots[key];
		if (!slot || key === "phi_kiem") {
			return "";
		}
		const mode = effectiveAppearance(slot, v);
		if (mode === "hidden") {
			return "";
		}
		const alt = mode === "alt";
		const fallback = alt ? ` data-fallback="${esc(a.layers[key])}"` : "";
		return `<img class="actor ${key}" src="${esc(alt ? a.alt[key] : a.layers[key])}"${fallback} alt="" draggable="false">`;
	}).join("");

	const swordSlot = slots.phi_kiem;
	const swordMode = swordSlot ? effectiveAppearance(swordSlot, v) : "hidden";
	const swordAlt = swordMode === "alt";
	const swordLayer =
		swordMode !== "hidden"
			? `<img class="actor phi_kiem" src="${esc(swordAlt ? a.alt.phi_kiem : a.layers.phi_kiem)}"${swordAlt ? ` data-fallback="${esc(a.layers.phi_kiem)}"` : ""} alt="" draggable="false">`
			: "";

	const auraKey = v.aura === "auto" ? (s.cultivator.technique.element ?? "vo") : v.aura;
	const auraHtml =
		auraKey === "off"
			? ""
			: `<i class="aura ${esc(auraKey)}" style="--turn:${(s.cultivator.realm % 4) * 90}deg"></i>`;

	return `<div class="portrait">
		${auraHtml}
		${swordLayer}
		<div class="portrait-body">
			${img(a.layers.base, "actor base", s.user.name)}
			${bodyLayers}
		</div>
	</div>`;
}

export function selection(s: Game, v: View) {
	const w = s.world;
	const place = w.locations.find((p) => p.id === v.place) ?? w.locations[0];
	return { place, vein: w.veins.find((m) => m.item === place.item) ?? w.veins[0] };
}

export function timer(r: Gate, now: number) {
	const t = Math.ceil(Math.max(0, r.expiresAt - now) / 1000);
	return [Math.floor(t / 60), t % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

const scenery = (url: string) => url.replace(/^\/assets\/pixel\//, "/assets/landscapes/");
const remap = (group: Record<string, string>) =>
	Object.fromEntries(Object.entries(group).map(([key, url]) => [key, scenery(url)]));

export function sceneryAssets(assets: Game["assets"], detailed: boolean): Game["assets"] {
	if (!detailed) {
		return assets;
	}
	return {
		...assets,
		art: {
			...assets.art,
			worldMap: scenery(assets.art.worldMap),
			sanctumBg: scenery(assets.art.sanctumBg),
		},
		scenes: remap(assets.scenes),
		thumbs: remap(assets.thumbs),
	};
}

// Ánh sáng và thời tiết chỉ để trang trí, theo giờ trên máy người chơi.
export function skyAt(now: number) {
	const hour = new Date(now).getHours();
	const light = hour < 5 || hour >= 19 ? "night" : hour < 7 || hour >= 17 ? "twilight" : "day";
	const weather = ["mist", "clear", "rain", "clear"][Math.floor(now / 1_800_000) % 4];
	return { light, weather };
}

export function frame(s: Game, v: View, body: string) {
	const c = s.cultivator;
	const a = s.assets;
	const w = s.world;
	const { light, weather } = skyAt(v.now);
	const hasGate = w.secretRealms.some((r) => r.expiresAt > v.now && !r.joined);

	const hotbarItems: Array<{
		id: MainTab;
		key: string;
		label: string;
		icon: string;
		signal?: boolean;
	}> = [
		{ id: "cultivator", key: "1", label: "Tu sĩ", icon: a.ui.profile },
		{ id: "bag", key: "2", label: "Hành trang", icon: a.ui.loadout },
		{ id: "map", key: "3", label: "Bản đồ", icon: a.ui.world },
		{ id: "secret", key: "4", label: "Bí cảnh", icon: a.ui.secret, signal: hasGate },
		{ id: "heaven", key: "5", label: "Thiên Đạo", icon: a.ui.social },
	];

	return `<header class="hud-bar" aria-label="Thanh trạng thái tu sĩ">
		<div class="hud-gauges">
			<div class="hud-chip stone" title="Linh thạch hiện có">
				${img(a.ui.jade, "hud-icon", "Linh thạch")}
				<div class="hud-metric">
					<span class="hud-label">Linh thạch</span>
					<strong class="hud-val">${fmtNum(c.points)}</strong>
				</div>
			</div>

			<div class="hud-chip gauge-chip" title="Tinh lực ${fmtNum(c.will.now)} / ${fmtNum(c.will.max)}">
				${a.ui.will ? img(a.ui.will, "hud-icon", "Tinh lực") : ""}
				<div class="hud-metric">
					<div class="hud-metric-top">
						<span class="hud-label">Tinh lực</span>
						<strong class="hud-val">${fmtNum(c.will.now)}/${fmtNum(c.will.max)}</strong>
					</div>
					<div class="px-bar will"><i style="width:${Math.min(100, Math.max(0, c.will.ratio * 100))}%"></i></div>
				</div>
			</div>

			<button type="button" class="hud-chip world-chip" data-open="levels" title="Xem tiến độ cấp thế giới">
				<div class="hud-metric">
					<span class="hud-label">Thế giới · Năm ${w.year}</span>
					<strong class="hud-val">Cấp ${w.level}<span class="world-name"> · ${esc(w.name)}</span></strong>
				</div>
			</button>

			<div class="hud-chip gauge-chip qi-chip" title="Linh khí ${fmtNum(c.currentQi)} / ${fmtNum(c.neededQi)}">
				${a.ui.qi ? img(a.ui.qi, "hud-icon", "Linh khí") : ""}
				<div class="hud-metric">
					<div class="hud-metric-top">
						<span class="hud-label">${esc(c.realmTitle)} · T${c.tier}</span>
						<strong class="hud-val">${c.full ? "Viên mãn" : `${Math.round(c.qiProgress * 100)}%`}</strong>
					</div>
					<div class="px-bar qi"><i style="width:${Math.min(100, Math.max(0, c.qiProgress * 100))}%"></i></div>
				</div>
			</div>
		</div>

		<div class="hud-actions">
			${s.mode === "demo" ? `<span class="demo-pill" title="Chế độ xem trước cục bộ">Xem trước</span>` : ""}
			<button type="button" class="px-btn icon-btn" data-sound-toggle aria-label="Âm thanh" aria-pressed="${v.sound}" title="${v.sound ? "Tắt tiếng click" : "Bật tiếng click"}">${a.ui["sound-on"] ? img(v.sound ? a.ui["sound-on"] : a.ui["sound-off"], "btn-icon", v.sound ? "Bật âm" : "Tắt âm") : v.sound ? "♪" : "✕"}</button>
			<button type="button" class="px-btn icon-btn" data-refresh aria-label="Đồng bộ lại" title="Đồng bộ lại" ${v.busy ? "disabled" : ""}>↻</button>
			<button type="button" class="px-btn icon-btn ${v.offline ? "danger" : ""}" data-open="menu" aria-label="Cài đặt" title="Cài đặt">⚙</button>
		</div>
	</header>

	<main class="stage-viewport" data-light="${light}" data-weather="${weather}" data-tab="${v.tab}">${body}</main>

	<nav class="hotbar" aria-label="Thanh công cụ chính">
		${hotbarItems
			.map(
				(
					item,
				) => `<button type="button" class="hotbar-slot" data-tab="${item.id}" aria-label="${item.label}" aria-current="${v.tab === item.id ? "page" : "false"}" title="${esc(item.label)} (Phím ${item.key})">
					<span class="hotbar-key">${item.key}</span>
					<span class="hotbar-icon">${img(item.icon)}${item.signal ? '<i class="signal"></i>' : ""}</span>
					<span class="hotbar-label">${esc(item.label)}</span>
				</button>`,
			)
			.join("")}
	</nav>`;
}

export function renderEquipSlot(s: Game, v: View, slotKey: string, interactive = false): string {
	const slot = s.cultivator.equipmentSlots.find((item) => item.slot === slotKey);
	if (!slot) {
		return "";
	}
	const eq = slot.equipped;
	const selected = v.slot === slot.slot;
	const overridden = Object.hasOwn(v.preview, slot.slot);
	const mode = effectiveAppearance(slot, v);
	const gradeCls = eq ? `grade-${eq.grade}` : "empty";
	const shortName = SHORT_SLOT_NAMES[slot.slot] ?? slot.name;
	const dragAttrs = interactive
		? ` data-drop-slot="${esc(slot.slot)}"${eq ? ` draggable="true" data-drag-equipped="${esc(slot.slot)}"` : ""}`
		: "";

	return `<button type="button" class="equip-tile ${gradeCls} ${selected ? "selected" : ""} ${overridden ? "previewing" : ""}" data-slot="${esc(slot.slot)}"${dragAttrs} aria-pressed="${selected}" title="${esc(slot.name)}${eq ? `: ${nameOf(eq.name)}` : " (Trống)"}">
		<span class="equip-icon ${mode === "hidden" ? "dimmed" : ""}">${iconFor(s, slot, "", mode)}</span>
		<span class="equip-name">${esc(shortName)}</span>
		${eq && eq.level > 0 ? `<b class="equip-lv">+${eq.level}</b>` : ""}
		${eq?.broken ? `<b class="equip-broken" title="Đã hỏng">!</b>` : ""}
		${overridden ? `<b class="equip-try" title="Đang thử ngoại hình">Thử</b>` : ""}
	</button>`;
}

export function slotInspector(s: Game, v: View): string {
	const c = s.cultivator;
	const active = c.equipmentSlots.find((slot) => slot.slot === v.slot) ?? c.equipmentSlots[0];
	const eq = active.equipped;
	const currentMode = effectiveAppearance(active, v);
	const previewActive = hasPreviewChanges(v);
	const bonusParts: Array<string> = [];
	if (eq) {
		if (eq.capacityBonus > 0) {
			bonusParts.push(`Sức chứa +${fmtNum(eq.capacityBonus)}`);
		}
		for (const [k, val] of Object.entries(eq.bonuses)) {
			if (Number(val) > 0) {
				bonusParts.push(formatBonusValue(k, Number(val)));
			}
		}
	}
	const bonusText = bonusParts.join(" · ");

	return `<div class="slot-inspector parchment-card">
				<div class="slot-inspector-head">
					<div class="slot-inspector-title">
						${iconFor(s, active, "inspector-icon", currentMode)}
						<div>
							<h3>${eq ? nameOf(eq.name) : `${esc(active.name)} (Trống)`}</h3>
							<small>${eq ? `${nameOf(eq.gradeName)}${eq.unique ? " · Độc bản" : ""} · Ô cấp ${active.slotLevel}` : `Chưa trang bị · Ô cấp ${active.slotLevel}`}</small>
						</div>
					</div>
					<span class="mode-badge">${esc(previewLabel(currentMode))}</span>
				</div>

				${
					eq
						? `<div class="slot-inspector-stats">
								${bonusText ? `<p class="bonus-line">${esc(bonusText)}</p>` : ""}
								${eq.hiddenStat ? `<p class="hidden-line">${esc(eq.hiddenStat.name)}: ${esc(eq.hiddenStat.note)}</p>` : ""}
								<p class="dur-line">${eq.broken ? "Đã hỏng (mất tác dụng)" : "Độ bền"}: <strong>${eq.durability}/${eq.maxDurability}</strong> · Huyền Thiết: <strong>${fmtNum(c.bag.ore)}</strong></p>
							</div>`
						: `<p class="muted-note">Ô này đang trống. Mở Hành trang (phím 2) để mặc đồ hoặc bấm Thử ngoại hình.</p>`
				}

				<div class="slot-inspector-actions equipment-actions">
					<button type="button" class="px-btn sm" data-preview-cycle="${esc(active.slot)}">
						Thử ngoại hình<span>${esc(previewLabel(nextPreviewMode(currentMode)))}</span>
					</button>
					${
						previewActive && v.overlay === "slot"
							? `<button type="button" class="px-btn sm" data-preview-reset>Khôi phục</button>`
							: ""
					}
					<div class="locked-wrap">
						<button type="button" class="px-btn sm" data-action="take_off_gear" data-slot-target="${esc(active.slot)}" ${!active.canTakeOff || v.busy ? "disabled" : ""}>Tháo</button>
						${active.takeOffBlockReason ? `<small class="lock-reason">${esc(active.takeOffBlockReason)}</small>` : ""}
					</div>
					<div class="locked-wrap">
						<button type="button" class="px-btn sm primary" data-action="upgrade_gear" data-slot-target="${esc(active.slot)}" ${!active.canUpgradeGear || v.busy ? "disabled" : ""}>
							Nâng món${eq?.upgradeCost ? `<span>${fmtNum(eq.upgradeCost.points)} LT · ${eq.upgradeCost.ore} HT</span>` : ""}
						</button>
						${active.upgradeGearBlockReason ? `<small class="lock-reason">${esc(active.upgradeGearBlockReason)}</small>` : ""}
					</div>
					<div class="locked-wrap">
						<button type="button" class="px-btn sm" data-action="upgrade_slot" data-slot-target="${esc(active.slot)}" ${!active.canUpgradeSlot || v.busy ? "disabled" : ""}>
							Nâng ô${active.slotUpgradeCost ? `<span>${fmtNum(active.slotUpgradeCost.points)} LT · ${active.slotUpgradeCost.ore} HT</span>` : ""}
						</button>
						${active.upgradeSlotBlockReason ? `<small class="lock-reason">${esc(active.upgradeSlotBlockReason)}</small>` : ""}
					</div>
					<div class="locked-wrap">
						<button type="button" class="px-btn sm" data-action="repair_gear" ${!c.bag.canRepairAll || v.busy ? "disabled" : ""}>
							Sửa hết${c.bag.repairAllCost > 0 ? `<span>${fmtNum(c.bag.repairAllCost)} LT</span>` : ""}
						</button>
						${c.bag.repairBlockReason ? `<small class="lock-reason">${esc(c.bag.repairBlockReason)}</small>` : ""}
					</div>
				</div>
			</div>`;
}

export function cultivatorScreen(s: Game, v: View, rightBody: string) {
	const c = s.cultivator;
	const previewActive = hasPreviewChanges(v);
	const tabs: Array<[CharSubTab, string]> = [
		["stats", "Chỉ số"],
		["potential", "Tiềm năng"],
		["skills", "Công pháp"],
	];
	if (v.narrow) {
		tabs.unshift(["gear", "Trang bị"]);
	}
	const tabBar = `<div class="subtab-bar" role="tablist" aria-label="Thông tin tu sĩ">
		${tabs.map(([id, label]) => `<button type="button" role="tab" class="px-btn tab-btn" data-char-sub="${id}" aria-selected="${v.charSub === id}">${label}</button>`).join("")}
	</div>`;
	return `<section class="cultivator-layout" data-pane="${v.charSub}">
		${v.narrow ? tabBar : ""}
		<div class="paperdoll-panel wood-panel">
			<div class="paperdoll-head">
				<div>
					<h1 class="char-name">${esc(s.user.name)}</h1>
					<p class="char-realm">${esc(c.realmFullName)} <span>Chiến lực <strong>${fmtNum(c.combat.power)}</strong></span></p>
				</div>
				<label class="aura-picker">Hào quang
					<select data-aura-choice class="px-select" aria-label="Thử hào quang">
						${AURA_OPTIONS.map(([key, label]) => `<option value="${key}" ${v.aura === key ? "selected" : ""}>${esc(label)}</option>`).join("")}
					</select>
				</label>
			</div>

			${
				previewActive
					? `<div class="preview-banner" role="status">
							<span>Đang thử ngoại hình</span>
							<button type="button" class="px-btn sm" data-preview-reset>Khôi phục</button>
						</div>`
					: ""
			}

			<div class="paperdoll-arena" style="--sanctum-bg:url('${esc(s.assets.art.sanctumBg)}')">
				<div class="equip-col left" aria-label="Ô trang bị trái">
					${LEFT_SLOTS.map((key) => renderEquipSlot(s, v, key, true)).join("")}
				</div>

				<div class="portrait-stage">
					${portrait(s, v)}
				</div>

				<div class="equip-col right" aria-label="Ô trang bị phải">
					${RIGHT_SLOTS.map((key) => renderEquipSlot(s, v, key, true)).join("")}
				</div>
			</div>

			${v.compact ? "" : slotInspector(s, v)}
		</div>
		<aside class="inspector-panel parchment-panel">
			${v.narrow ? "" : tabBar}
			<div class="panel-scroll">${rightBody}</div>
		</aside>
	</section>`;
}

export function world(s: Game, v: View) {
	const w = s.world;
	const { place } = selection(s, v);
	const gate =
		w.secretRealms.find((r) => r.expiresAt > v.now && !r.joined) ??
		w.secretRealms.find((r) => r.expiresAt > v.now);
	const h = w.harvest;
	const targetVein =
		w.veins.find((m) => (h.item ? m.item === h.item : m.canHarvest)) ??
		w.veins.find((m) => m.unlocked) ??
		w.veins[0];
	const harvestTarget = w.locations.find((p) => p.item === targetVein.item) ?? w.locations[0];
	let harvestNote = "Linh mạch khả dụng";
	if (h.resonanceReady && !h.bonusClaimed) {
		harvestNote = "Nhận cộng hưởng (+1)";
	} else if (h.done) {
		harvestNote = h.bonusClaimed ? "Đã nhận cộng hưởng" : `Cộng hưởng ${h.participants}/${h.goal}`;
	} else if (!targetVein.unlocked) {
		harvestNote = `Linh mạch mở ở cấp ${targetVein.level}`;
	} else if (!targetVein.canHarvest) {
		harvestNote = h.active ? "Xem linh mạch" : "Cần tu luyện hôm nay";
	}

	const countdown = gate ? `<time data-until="${gate.expiresAt}">${timer(gate, v.now)}</time>` : "";
	return `<div class="overworld-shell wood-panel" data-zoomed="${v.zoom > 1}">
		<div class="map-scroll" tabindex="0" aria-label="Bản đồ sơn hà">
		<div class="overworld-canvas" style="--map-size:${v.zoom * 100}%">
			${img(s.assets.art.worldMap, "overworld-bg", "Bản đồ sơn hà")}
			${w.locations
				.map((p) => {
					const m = w.veins.find((vein) => vein.item === p.item) ?? w.veins[0];
					const on = p.id === place.id;
					return `<button type="button" class="pin ${!m.unlocked ? "locked" : ""} ${on ? "active" : ""}" style="--x:${p.x}%;--y:${p.y}%" aria-pressed="${on}" data-place="${esc(p.id)}" aria-label="${esc(p.region)}${m.unlocked ? "" : ` · Cấp ${m.level}`}" title="${esc(p.region)}">
						${on && m.unlocked ? `<span class="pin-avatar">${img(s.assets.layers.base)}</span>` : !m.unlocked ? '<i class="lock"></i>' : '<i class="pin-seal"></i>'}
						<span class="pin-label">${esc(p.region)}${!m.unlocked ? ` <b>C${m.level}</b>` : ""}</span>
					</button>`;
				})
				.join("")}
			${gate ? `<button type="button" class="portal" data-tab="secret">${img(s.assets.ui.gate)}<b>Bí cảnh · ${countdown}</b><span class="px-btn sm primary">${gate.joined ? "Đã vào" : "Tiến vào"}</span></button>` : ""}
		</div>
		</div>
		<div class="map-tools">
			<button type="button" class="map-task-banner ${h.resonanceReady && !h.bonusClaimed ? "ready" : ""}" data-place="${esc(harvestTarget.id)}">
				${img(s.assets.ui.lotus)}<span>${esc(harvestNote)}</span>
			</button>
			${gate ? `<button type="button" class="map-countdown" data-tab="secret">Bí cảnh ${countdown}</button>` : ""}
			<div class="map-zoom" role="group" aria-label="Tỉ lệ bản đồ">
				<button class="px-btn sm" data-zoom="-0.5" aria-label="Thu nhỏ" ${v.zoom <= 1 ? "disabled" : ""}>−</button>
				<button class="px-btn sm" data-zoom="0.5" aria-label="Phóng to" ${v.zoom >= 2 ? "disabled" : ""}>+</button>
			</div>
		</div>
	</div>`;
}

export function placeDetail(s: Game, v: View) {
	const { place: p, vein: m } = selection(s, v);
	const h = s.world.harvest;
	let label = "Khai thác";
	let reason = "";
	if (!m.unlocked) {
		label = `Mở ở cấp ${m.level}`;
		reason = `Thế giới cần đạt cấp ${m.level} để khai thác linh mạch này.`;
	} else if (h.done) {
		label = m.harvested ? "Đã khai thác" : "Đã dùng lượt hôm nay";
		reason = "Mỗi ngày chỉ khai thác 1 linh mạch.";
	} else if (!h.active) {
		label = "Cần tu luyện hôm nay";
		reason = "Nhắn tin hoặc treo voice hôm nay trước khi khai thác.";
	}
	const ready = h.resonanceReady && !h.bonusClaimed;
	return `<div class="region-detail">
		${img(s.assets.thumbs[p.id], "panorama", p.title)}
		<div class="region-head">
			<div>
				<h3>${esc(p.region)}</h3>
				<small>${esc(p.title)}</small>
			</div>
			<button type="button" class="px-btn sm" data-open="scene">Ngắm cảnh</button>
		</div>
		<div class="region-vein parchment-card">
			<div class="yield">${img(m.icon)} <span><strong>${esc(m.name)}</strong><small>${nameOf(m.itemLabel)} × ${m.count} · Trong túi ${m.stock}</small></span></div>
			<div class="progress-line">Cộng hưởng ${h.participants}/${h.goal}
				<span aria-hidden="true">${Array.from({ length: h.goal }, (_, i) => `<i class="${i < h.participants ? "lit" : ""}"></i>`).join("")}</span>
			</div>
		</div>
		${
			ready
				? `<button type="button" class="px-btn primary full" data-action="claim_resonance" ${v.busy ? "disabled" : ""}>Nhận cộng hưởng (+1 ${nameOf(h.itemLabel ?? "")})</button>`
				: `<div class="locked-wrap full">
						<button type="button" class="px-btn primary full" data-action="harvest_vein" data-item="${m.item}" ${v.busy || !m.canHarvest ? "disabled" : ""}>${esc(label)}</button>
						${reason ? `<small class="lock-reason">${esc(reason)}</small>` : ""}
					</div>`
		}
		${h.bonusClaimed ? "<small class='muted-note'>Đã nhận cộng hưởng hôm nay.</small>" : ""}
	</div>`;
}

export function secrets(s: Game, v: View, gates: Array<Gate>) {
	const open = gates.filter((g) => g.expiresAt > v.now).length;
	const gateArt = `<div class="gate-scene" aria-hidden="true">${img(s.assets.scenes["bong-lai"], "gate-landscape")}${img(s.assets.ui.gate, "gate-art")}</div>`;
	return `<section class="screen-panel parchment-panel secret-panel">
		<div class="section-head">
			<h2>Bí cảnh</h2>
			<span>${open} cổng đang mở</span>
		</div>
		<div class="gates">${
			gates.length
				? gates
						.map((r, i) => {
							const closed = r.expiresAt <= v.now;
							const disabled = closed || r.joined || v.busy || v.offline;
							const reason = closed
								? "Cổng đã đóng, chờ bot chốt thưởng"
								: r.joined
									? "Bạn đã ghi danh lượt này"
									: v.offline
										? "Đang mất kết nối máy chủ"
										: "";
							return `<article class="event parchment-card ${closed ? "closed" : ""}">
								${gateArt}
								<div class="gate-info">
								<div class="event-top">
									<h3>Cổng bí cảnh${gates.length > 1 ? " " + (i + 1) : ""}</h3>
									<time data-until="${r.expiresAt}">${timer(r, v.now)}</time>
								</div>
								<p class="event-meta">${r.participants} đạo hữu đã ghi danh</p>
								<div class="gate-rewards">
									<span>${img(s.assets.ui.jade)}${fmtNum(r.points)} linh thạch</span>
									<span>${img(s.assets.ui.qi)}${fmtNum(r.qi)} linh khí</span>
								</div>
								${r.allies.length ? `<small>Trợ lực: ${r.allies.map(esc).join(", ")}</small>` : ""}
								<div class="event-actions">
									<div class="locked-wrap">
										<button type="button" class="px-btn primary" data-action="join_secret_realm" data-id="${esc(r.id)}" ${disabled ? "disabled" : ""}>${closed ? "Đã đóng" : r.joined ? "Đã tham gia" : "Tiến vào"}</button>
										${reason ? `<small class="lock-reason">${esc(reason)}</small>` : ""}
									</div>
									${r.messageUrl && r.messageUrl.startsWith("https://discord.com/channels/") ? `<a class="px-btn" href="${esc(r.messageUrl)}" target="_blank" rel="noreferrer">Discord ↗</a>` : ""}
								</div>
							</div>
							</article>`;
						})
						.join("")
				: `<div class="event parchment-card closed">${gateArt}<div class="gate-info"><h3>Chưa có bí cảnh đang mở</h3><p>Khi cổng mở, biểu tượng Bí cảnh sẽ sáng lên.</p><button class="px-btn primary" type="button" data-tab="map">Khám phá bản đồ</button></div></div>`
		}</div>
	</section>`;
}
