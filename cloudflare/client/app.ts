import { connectDiscordActivity } from "./discord.ts";
import type { ActivityAuth } from "./discord.ts";
import {
	AURA_OPTIONS,
	sceneryAssets,
	skyAt,
	frame,
	cultivatorScreen,
	slotInspector,
	world,
	secrets,
	placeDetail,
	selection,
	effectiveAppearance,
	nextPreviewMode,
	bar,
	esc,
	fmtNum,
	nameOf,
	img,
} from "./game.ts";
import type {
	AuraChoice,
	BagFilter,
	BagSort,
	CharSubTab,
	ConfirmModal,
	Game,
	Gate,
	MainTab,
	MotionMode,
	PreviewMode,
	SocialTab,
	View,
} from "./game.ts";
import {
	charStats,
	charPotential,
	charSkills,
	bagScreen,
	bagResults,
	bagInspector,
	lureControls,
	filteredBag,
	heavenScreen,
} from "./details.ts";
import { playUiSound } from "./sound.ts";

function required<T extends Element>(selector: string): T {
	const el = document.querySelector<T>(selector);
	if (!el) {
		throw new Error("Thiếu phần tử " + selector);
	}
	return el;
}
const root = required<HTMLElement>("#app");
const sheet = required<HTMLDialogElement>("#sheet");
const toasts = required<HTMLElement>("#toast-root");

const prefersReduced =
	typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const savedMotion = window.localStorage.getItem("xianxia-motion");
const initialMotion: MotionMode =
	savedMotion === "reduced" || (!savedMotion && prefersReduced) ? "reduced" : "animated";
const initialSound = window.localStorage.getItem("xianxia-sound") !== "off";

let detailed = window.localStorage.getItem("xianxia-scenery") !== "simple";
let originalAssets: Game["assets"];
const narrow = window.matchMedia("(max-width: 720px) and (min-height: 541px), (max-width: 559px)");
const compact = window.matchMedia("(max-width: 960px), (max-height: 640px)");
const v: View = {
	narrow: narrow.matches,
	compact: compact.matches,
	bagEquipment: false,
	zoom: 1,
	tab: "cultivator",
	charSub: narrow.matches ? "gear" : "stats",
	socialTab: "npcs",
	slot: "vu_khi",
	bagSelected: "",
	bagFilter: "all",
	bagSort: "grade",
	bagSearch: "",
	preview: {},
	aura: "auto",
	place: "",
	overlay: "",
	confirm: null,
	demoLevel: 7,
	motion: initialMotion,
	sound: initialSound,
	busy: false,
	now: 0,
	offline: false,
};

let auth: ActivityAuth, state: Game;
let scope: "all" | "mine" = "all",
	npcId = "",
	request = 0,
	synced = 0;
let recentlyClosed: Array<Gate> = [];
let dragPayload:
	| { kind: "gear"; gearId: number; slot: string }
	| { kind: "equipped"; slot: string }
	| null = null;
const back: Array<string> = [];
const pendingRequestIds = new Map<string, string>();

function applyMotion(motion: MotionMode) {
	document.documentElement.dataset.motion = motion;
}
applyMotion(v.motion);

function toast(message: string, success = false) {
	const el = document.createElement("div");
	if (success) {
		el.className = "reward";
	}
	el.textContent = message;
	toasts.replaceChildren(el);
	window.setTimeout(() => el.remove(), 3500);
}

function makeRequestId(key: string): string {
	const existing = pendingRequestIds.get(key);
	if (existing) {
		return existing;
	}
	const created =
		typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
			? crypto.randomUUID()
			: `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
	pendingRequestIds.set(key, created);
	return created;
}

function sheetContents(): [string, string] {
	const w = state.world;
	const a = state.assets;
	const { place, vein } = selection(state, v);
	switch (v.overlay) {
		case "lure":
			return ["Đan dụ yêu và sửa trang bị", lureControls(state, v)];
		case "slot":
			return ["Trang bị", slotInspector(state, v)];
		case "item": {
			const selected = filteredBag(state, v).find((entry) => entry.id === v.bagSelected);
			return [
				"Chi tiết vật phẩm",
				bagInspector(state, v, selected) || "<p>Vật phẩm không còn trong túi.</p>",
			];
		}
		case "confirm": {
			const c = v.confirm;
			if (!c) {
				return ["Xác nhận", ""];
			}
			return [
				c.title,
				`<div class="confirm-box">
					<p>${esc(c.body)}</p>
					<div class="confirm-actions">
						<button type="button" class="px-btn ${c.danger ? "danger" : "primary"}" data-confirm-ok ${v.busy ? "disabled" : ""}>${esc(c.confirmLabel)}</button>
						<button type="button" class="px-btn" data-close>Hủy</button>
					</div>
				</div>`,
			];
		}
		case "place":
			return [place.region, placeDetail(state, v)];
		case "scene":
			return [
				place.title,
				`<article class="scene">
					${img(a.scenes[place.id], "", place.region)}
					<p>${esc(place.description)}</p>
					<div class="scene-vein parchment-card">
						<strong>${esc(vein.name)}</strong>
						<small>${nameOf(vein.itemLabel)} × ${vein.count} · Đan phương: ${nameOf(vein.pillLabel)} · Khí phổ: ${nameOf(vein.toolLabel)}</small>
					</div>
				</article>`,
			];
		case "levels":
			return [
				"Tiến độ thế giới",
				`<div class="world-summary parchment-card">
					<div><h3>${esc(w.name)} · Cấp ${w.level}</h3><small>${esc(state.guild.name)} · Năm ${w.year} · +${w.speedBonus}% linh khí</small></div>
					${bar(w.progress, "Cấp thế giới")}
					<small>${fmtNum(w.qi)} / ${fmtNum(w.nextQi)} linh khí · Đến ${esc(w.nextName)}</small>
					${w.omen ? `<div class="chip jade">${esc(w.omen.name)} · ${esc(w.omen.text)}</div>` : ""}
					${w.boost ? `<div class="chip gold">Linh khí ×${w.boost.rate} · Còn ${Math.max(0, Math.ceil((w.boost.endsAt - v.now) / 60_000))}p</div>` : ""}
				</div>
				<div class="compact-list">
					${w.levels
						.map(
							(l) => `<div class="compact-row ${l.current ? "self" : ""}">
								<span><strong>${l.reached ? "✓ " : ""}${l.level} · ${esc(l.name)}</strong><small>${fmtNum(l.qi)} linh khí · +${l.speed}%</small></span>
								<span class="tag-gold">${fmtNum(l.points)} LT</span>
							</div>`,
						)
						.join("")}
				</div>`,
			];
		default:
			return [
				"Cài đặt",
				`<p class="muted-note">${esc(state.guild.name)}</p>
				<div class="menu">
					<button type="button" class="px-btn" data-open="levels">Tiến độ thế giới</button>
					<button type="button" class="px-btn" data-sound-toggle>Âm thanh click: ${v.sound ? "Bật" : "Tắt"}</button>
					<button type="button" class="px-btn" data-scenery>Phong cảnh: ${detailed ? "Chi tiết" : "Tối giản"}</button>
					<button type="button" class="px-btn" data-motion="${v.motion === "animated" ? "reduced" : "animated"}">Chuyển động: ${v.motion === "animated" ? "Bật" : "Giảm"}</button>
					<button type="button" class="px-btn" data-refresh>Đồng bộ lại</button>
					<button type="button" class="px-btn" data-reconnect>Kết nối lại</button>
				</div>
				${
					state.mode === "demo"
						? `<div class="demo-levels">
								<small>Đổi cấp thế giới mẫu (Xem trước):</small>
								<div class="demo-level-row">
									${[1, 7, 15, 16]
										.map(
											(lvl) =>
												`<button type="button" class="px-btn sm ${v.demoLevel === lvl ? "primary" : ""}" data-demo-level="${lvl}">Cấp ${lvl}</button>`,
										)
										.join("")}
								</div>
							</div>`
						: ""
				}`,
			];
	}
}

function drawSheet() {
	if (!v.overlay) {
		if (sheet.open) {
			sheet.insertAdjacentElement("afterend", toasts);
			sheet.close();
		}
		return;
	}
	const [title, body] = sheetContents();
	const prev =
		sheet.dataset.page === v.overlay ? (sheet.querySelector(".sheet-body")?.scrollTop ?? 0) : 0;
	sheet.setAttribute("data-page", v.overlay);
	sheet.innerHTML = `<header><h2 id="sheet-title">${esc(title)}</h2><button type="button" class="px-btn icon-btn sm" aria-label="Đóng" data-close>×</button></header><div class="sheet-body">${body}</div>`;
	sheet.insertAdjacentElement("beforeend", toasts);
	if (!sheet.open) {
		sheet.showModal();
	}
	required<HTMLElement>("#sheet .sheet-body").scrollTop = prev;
}

function openPanel(id: string) {
	if (v.overlay && id !== v.overlay) {
		back.push(v.overlay);
	}
	v.overlay = id;
	drawSheet();
	required<HTMLElement>("#sheet .sheet-body").scrollTop = 0;
	sheet.querySelector("button")?.focus({ preventScroll: true });
}

function openConfirm(modal: ConfirmModal) {
	v.confirm = modal;
	openPanel("confirm");
}

function closePanel(all = false) {
	if (all) {
		back.length = 0;
	}
	if (v.overlay === "confirm") {
		v.confirm = null;
	}
	v.overlay = back.pop() ?? "";
	drawSheet();
	if (sheet.open) {
		sheet.querySelector("button")?.focus({ preventScroll: true });
	}
}

function mainBody(): string {
	switch (v.tab) {
		case "cultivator": {
			const right =
				v.charSub === "potential"
					? charPotential(state, v.busy)
					: v.charSub === "skills"
						? charSkills(state)
						: charStats(state);
			return cultivatorScreen(state, v, right);
		}
		case "bag":
			return bagScreen(state, v);
		case "map":
			return world(state, v);
		case "secret": {
			const gates = [
				...state.world.secretRealms.filter((e) => e.expiresAt > v.now),
				...recentlyClosed,
			];
			return secrets(state, v, gates);
		}
		case "heaven":
			return heavenScreen(state, v.socialTab, npcId, scope);
	}
}

const scrollRegions = [
	".stage-viewport",
	".paperdoll-panel",
	".bag-equip-col",
	".bag-main-col",
	".bag-grid",
	".panel-scroll",
	".npc-strip",
	".map-scroll",
	".gates",
];
function draw(resetRegion?: string) {
	if (!state) {
		return;
	}
	const active = document.activeElement;
	const search = root.querySelector<HTMLInputElement>("input[data-bag-search]:focus");
	const searchPos = search?.selectionStart ?? null;
	const focusKey = active?.matches("button, select")
		? [...active.attributes]
				.flatMap((a) =>
					a.name.startsWith("data-") ? [`[${a.name}="${CSS.escape(a.value)}"]`] : [],
				)
				.join("")
		: "";
	const sameTab = root.querySelector("main")?.dataset.tab === v.tab;
	const offsets = sameTab
		? scrollRegions.flatMap((selector) => {
				const el = root.querySelector(selector);
				if (!el || selector === resetRegion || (!el.scrollTop && !el.scrollLeft)) {
					return [];
				}
				return [{ selector, top: el.scrollTop, left: el.scrollLeft }];
			})
		: [];
	root.innerHTML = frame(state, v, mainBody());
	for (const { selector, top, left } of offsets) {
		root.querySelector(selector)?.scrollTo(left, top);
	}
	drawSheet();
	if (search) {
		const input = root.querySelector<HTMLInputElement>("[data-bag-search]");
		if (input) {
			input.focus({ preventScroll: true });
			if (searchPos !== null) {
				input.setSelectionRange(searchPos, searchPos);
			}
		}
	} else if (focusKey) {
		(sheet.open ? sheet : root)
			.querySelector<HTMLElement>(focusKey)
			?.focus({ preventScroll: true });
	}
}

function resizeView() {
	if (v.narrow !== narrow.matches) {
		v.charSub = narrow.matches ? "gear" : "stats";
		v.narrow = narrow.matches;
	}
	v.compact = compact.matches;
	draw();
}
narrow.addEventListener("change", resizeView);
compact.addEventListener("change", resizeView);

function applyScenery() {
	state.assets = sceneryAssets(originalAssets, detailed);
	root.style.setProperty("--landscape-bg", `url("${state.assets.art.sanctumBg}")`);
}

function install(next: Game) {
	const ascended =
		state?.mode === "live" &&
		next.mode === "live" &&
		state.user.id === next.user.id &&
		state.guild.id === next.guild.id &&
		(next.cultivator.realm > state.cultivator.realm ||
			(next.cultivator.realm === state.cultivator.realm &&
				next.cultivator.tier > state.cultivator.tier));
	if (next.mode === "live") {
		const expired =
			state?.world.secretRealms.filter(
				(e) => e.expiresAt <= next.now && !next.world.secretRealms.some((r) => r.id === e.id),
			) ?? [];
		recentlyClosed = [
			...expired,
			...recentlyClosed.filter((r) => !expired.some((e) => e.id === r.id)),
		]
			.filter((r) => r.expiresAt > next.now - 300_000)
			.slice(0, 5);
	} else {
		recentlyClosed = [];
	}
	state = next;
	originalAssets = next.assets;
	applyScenery();
	applyMotion(v.motion);
	synced = performance.now();
	v.now = state.now;
	v.offline = false;
	if (!v.place) {
		v.place = state.world.locations[0].id;
	}
	if (!npcId && state.npcs.length) {
		npcId = String(state.npcs[0].id);
	}
	return ascended ? `Đột phá · ${next.cultivator.realmFullName}` : "";
}

async function fetchState(loud = false) {
	if (v.busy) {
		return;
	}
	const id = ++request;
	const session = auth;
	const live = session.mode === "live";
	try {
		const res = await fetch(
			live
				? "/api/activity/state?guild_id=" + encodeURIComponent(session.guildId)
				: `/api/activity/state?demo=1&level=${v.demoLevel}`,
			{
				headers: live ? { Authorization: "Bearer " + session.sessionToken } : {},
				signal: AbortSignal.timeout(12_000),
			},
		);
		if (!res.ok) {
			throw Error("Không tải được dữ liệu (" + res.status + ")");
		}
		const next: Game = await res.json();
		if (id !== request) {
			return;
		}
		if (live && next.mode !== "live") {
			throw Error("Phiên đã hết hạn.");
		}
		const milestone = install(next);
		draw();
		if (milestone) {
			toast(milestone, true);
		} else if (loud) {
			toast("Đã đồng bộ.");
		}
	} catch (error) {
		if (id !== request) {
			return;
		}
		v.offline = true;
		if (state) {
			draw();
			toast("Chưa đồng bộ được. Hãy kết nối lại.");
		} else {
			root.innerHTML = `<div class="loading-screen">${esc(error)} <button type="button" data-reconnect class="px-btn">Thử lại</button></div>`;
		}
	}
}

type ActionArgs = {
	item?: string;
	stat?: string;
	eventId?: string;
	gearId?: number;
	slot?: string;
};

function recomputeDemoRepair() {
	const c = state.cultivator;
	const total = c.equipmentSlots.reduce((sum, s) => sum + (s.equipped?.repairCost ?? 0), 0);
	c.bag.repairAllCost = total;
	c.bag.canRepairAll = total > 0 && c.points >= total;
	c.bag.repairBlockReason =
		total <= 0
			? "Trang bị đang mặc còn nguyên vẹn."
			: c.points < total
				? `Thiếu ${fmtNum(total - c.points)} linh thạch.`
				: null;
}

function spendDemoOre(count: number) {
	const bag = state.cultivator.bag;
	bag.ore -= count;
	const ore = bag.items.find((item) => item.key === "huyen_thiet");
	if (ore) {
		ore.count = bag.ore;
		if (!ore.count) {
			bag.items = bag.items.filter((item) => item !== ore);
		}
	}
}

function simulate(action: string, args: ActionArgs) {
	const w = state.world;
	const c = state.cultivator;
	const h = w.harvest;
	if (action === "join_secret_realm") {
		const gate = w.secretRealms.find((r) => r.id === args.eventId);
		if (!gate || gate.joined || gate.expiresAt <= v.now) {
			return;
		}
		gate.participants++;
		gate.joined = true;
		toast("Đã tiến vào bí cảnh.", true);
	} else if (action === "raise_stat") {
		const attr = c.attributes.find((a: { key: string }) => a.key === args.stat);
		if (!attr?.canRaise || c.potential <= 0) {
			return;
		}
		c.potential--;
		attr.points++;
		if (attr.next !== null) {
			attr.progress = Math.min(1, (attr.points - attr.start) / (attr.next - attr.start));
		}
		if (!c.potential) {
			for (const a of c.attributes) {
				a.canRaise = false;
			}
		}
		toast(`Đã cộng +1 ${attr.name}.`);
	} else if (action === "wear_gear") {
		const idx = c.looseGear.findIndex((g) => g.id === args.gearId);
		if (idx < 0) {
			toast("Không tìm thấy trang bị.");
			return;
		}
		const chosen = c.looseGear[idx];
		if (!chosen.canWear) {
			toast(chosen.wearBlockReason ?? "Không thể mặc trang bị này.");
			return;
		}
		const slotObj = c.equipmentSlots.find((s) => s.slot === chosen.slot);
		if (!slotObj) {
			return;
		}
		const prev = slotObj.equipped;
		c.looseGear.splice(idx, 1);
		if (prev) {
			c.looseGear.unshift({
				...prev,
				id: prev.id ?? Math.floor(Math.random() * 10_000) + 500,
				canWear: true,
				wearBlockReason: null,
			});
		} else {
			c.bag.used = Math.max(0, c.bag.used - chosen.size);
		}
		slotObj.equipped = chosen;
		slotObj.canTakeOff = true;
		slotObj.takeOffBlockReason = null;
		recomputeDemoRepair();
		toast(`Đã mặc ${chosen.name}.`, true);
	} else if (action === "take_off_gear") {
		if (args.slot === "dan") {
			if (!c.lureSlot.canTakeOff || c.lureSlot.count <= 0) {
				return;
			}
			c.lureSlot.count = 0;
			c.lureSlot.item = null;
			c.lureSlot.label = null;
			c.lureSlot.canTakeOff = false;
			c.lureSlot.takeOffBlockReason = "Ô đan đang trống.";
			toast("Đã tháo đan dụ yêu.");
			draw();
			return;
		}
		const slotObj = c.equipmentSlots.find((s) => s.slot === args.slot);
		if (!slotObj?.equipped) {
			return;
		}
		const removed = slotObj.equipped;
		if (c.bag.used + removed.size > c.bag.capacity) {
			toast("Túi không đủ chỗ để tháo trang bị này.");
			return;
		}
		slotObj.equipped = null;
		slotObj.canTakeOff = false;
		slotObj.takeOffBlockReason = "Ô trang bị đang trống.";
		slotObj.canUpgradeGear = false;
		slotObj.upgradeGearBlockReason = "Chưa mặc trang bị ở ô này.";
		c.bag.used += removed.size;
		c.looseGear.unshift({
			...removed,
			id: removed.id ?? Math.floor(Math.random() * 10_000) + 500,
			canWear: true,
			wearBlockReason: null,
		});
		recomputeDemoRepair();
		toast(`Đã tháo ${slotObj.name} và cất vào túi.`);
	} else if (action === "upgrade_gear") {
		const slotObj = c.equipmentSlots.find((s) => s.slot === args.slot);
		const cost = slotObj?.equipped?.upgradeCost;
		if (!slotObj?.equipped || !cost || c.points < cost.points || c.bag.ore < cost.ore) {
			toast("Không đủ linh thạch hoặc Huyền Thiết.");
			return;
		}
		c.points -= cost.points;
		spendDemoOre(cost.ore);
		slotObj.equipped.level += 1;
		slotObj.equipped.name = slotObj.equipped.name.replace(/\+\d+/, `+${slotObj.equipped.level}`);
		recomputeDemoRepair();
		toast(`Đã nâng cấp ${slotObj.equipped.name}.`, true);
	} else if (action === "upgrade_slot") {
		const slotObj = c.equipmentSlots.find((s) => s.slot === args.slot);
		const cost = slotObj?.slotUpgradeCost;
		if (!slotObj || !cost || c.points < cost.points || c.bag.ore < cost.ore) {
			toast("Không đủ linh thạch hoặc Huyền Thiết.");
			return;
		}
		c.points -= cost.points;
		spendDemoOre(cost.ore);
		slotObj.slotLevel += 1;
		toast(`Ô ${slotObj.name} đã lên cấp ${slotObj.slotLevel}.`, true);
	} else if (action === "repair_gear") {
		if (!c.bag.canRepairAll || c.bag.repairAllCost <= 0) {
			return;
		}
		const cost = c.bag.repairAllCost;
		c.points -= cost;
		for (const s of c.equipmentSlots) {
			if (s.equipped) {
				s.equipped.durability = s.equipped.maxDurability;
				s.equipped.broken = false;
				s.equipped.repairCost = 0;
			}
		}
		recomputeDemoRepair();
		toast(`Đã sửa hết trang bị, tốn ${fmtNum(cost)} linh thạch.`);
	} else if (action === "sell_gear") {
		const idx = c.looseGear.findIndex((g) => g.id === args.gearId);
		if (idx < 0) {
			return;
		}
		const [sold] = c.looseGear.splice(idx, 1);
		c.points += sold.sellPrice;
		c.bag.used = Math.max(0, c.bag.used - sold.size);
		recomputeDemoRepair();
		toast(`Đã bán ${sold.name}, nhận ${fmtNum(sold.sellPrice)} linh thạch.`);
	} else if (action === "use_item") {
		const idx = c.bag.items.findIndex((i) => i.key === args.item);
		if (idx < 0 || !c.bag.items[idx].canUse) {
			return;
		}
		const it = c.bag.items[idx];
		it.count -= 1;
		if (it.count <= 0) {
			c.bag.items.splice(idx, 1);
		}
		if (it.key.startsWith("hoi_luc")) {
			c.will.now = Math.min(c.will.max, c.will.now + 40);
			c.will.ratio = c.will.now / Math.max(1, c.will.max);
		} else if (it.key.startsWith("tu_khi")) {
			c.currentQi = Math.min(c.neededQi, c.currentQi + 10_000);
			c.qiProgress = c.currentQi / Math.max(1, c.neededQi);
		}
		toast(`Đã dùng ${it.name}.`);
	} else if (action === "sell_item") {
		const idx = c.bag.items.findIndex((i) => i.key === args.item);
		if (idx < 0 || !c.bag.items[idx].canSell) {
			return;
		}
		const [sold] = c.bag.items.splice(idx, 1);
		if (sold.key === "huyen_thiet") {
			c.bag.ore = 0;
		}
		const earned = sold.sellPrice * sold.count;
		c.points += earned;
		c.bag.used = Math.max(0, c.bag.used - sold.space);
		recomputeDemoRepair();
		toast(`Đã bán ${fmtNum(sold.count)} × ${sold.name}, nhận ${fmtNum(earned)} linh thạch.`);
	} else if (action === "discard_item") {
		const idx = c.bag.items.findIndex((i) => i.key === args.item);
		if (idx < 0 || !c.bag.items[idx].canDiscard) {
			return;
		}
		const [dropped] = c.bag.items.splice(idx, 1);
		if (dropped.key === "huyen_thiet") {
			c.bag.ore = 0;
		}
		c.bag.used = Math.max(0, c.bag.used - dropped.space);
		toast(`Đã vứt ${fmtNum(dropped.count)} × ${dropped.name}.`);
	} else if (action === "harvest_vein" || action === "claim_resonance") {
		const claim = action === "claim_resonance";
		const vein = w.veins.find((m) => m.item === (claim ? h.item : args.item));
		if (!vein) {
			return;
		}
		if (claim) {
			if (!h.resonanceReady || h.bonusClaimed) {
				return;
			}
			h.bonusClaimed = true;
			h.resonanceReady = false;
		} else {
			if (!vein.canHarvest || h.done) {
				return;
			}
			vein.harvested = h.done = true;
			h.item = vein.item;
			h.itemLabel = vein.itemLabel;
			h.resonanceReady = ++h.participants >= h.goal;
			for (const m of w.veins) {
				m.canHarvest = false;
			}
		}
		const count = claim ? 1 : vein.count;
		vein.stock += count;
		const row = c.bag.items.find((i) => i.key === vein.item);
		if (row) {
			row.count += count;
		}
		toast("Đã nhận " + count + " × " + vein.itemLabel, true);
	}
	draw();
}

async function act(action: string, args: ActionArgs) {
	if (v.busy) {
		return;
	}
	if (auth.mode === "demo") {
		simulate(action, args);
		return;
	}
	if (v.offline) {
		await fetchState(true);
		return;
	}
	const opKey = `${action}:${args.item ?? ""}:${args.stat ?? ""}:${args.eventId ?? ""}:${args.gearId ?? ""}:${args.slot ?? ""}`;
	const requestId = makeRequestId(opKey);
	++request;
	v.busy = true;
	draw();
	try {
		const res = await fetch("/api/activity/action", {
			method: "POST",
			headers: { Authorization: "Bearer " + auth.sessionToken, "Content-Type": "application/json" },
			body: JSON.stringify({
				guildId: auth.guildId,
				action,
				payload: { ...args, requestId },
			}),
			signal: AbortSignal.timeout(12_000),
		});
		const data = await res.json<{ ok?: boolean; state?: Game; message?: string; error?: string }>();
		const message = data.message ?? data.error ?? "Không thể thực hiện.";
		if (data.state) {
			pendingRequestIds.delete(opKey);
			const milestone = install(data.state);
			toast(milestone ? `${message} · ${milestone}` : message, data.ok === true);
		} else {
			v.offline = true;
			toast(message);
		}
	} catch {
		// Giữ nguyên requestId trong pendingRequestIds để lần gửi lại dùng đúng requestId này.
		v.offline = true;
		toast("Đang kiểm tra lại kết quả…");
	} finally {
		v.busy = false;
		draw();
		if (v.offline) {
			void fetchState();
		}
	}
}

function switchTab(next: MainTab) {
	if (v.overlay) {
		closePanel(true);
	}
	if (v.tab !== next) {
		v.tab = next;
		v.zoom = 1;
		if (next === "bag") {
			v.bagEquipment = false;
		}
		playUiSound(v.sound, "tab");
		draw();
	}
}

// Touch and trackpads scroll natively. Allow grabbing the map with a mouse, too.
root.addEventListener("pointerdown", (event) => {
	if (event.pointerType !== "mouse" || event.button !== 0 || v.zoom === 1) {
		return;
	}
	const target = event.target as Element;
	const map = target.closest<HTMLElement>(".map-scroll");
	if (!map || target.closest("button")) {
		return;
	}
	const x = map.scrollLeft + event.clientX;
	const y = map.scrollTop + event.clientY;
	map.setPointerCapture(event.pointerId);
	const pan = (move: PointerEvent) => map.scrollTo(x - move.clientX, y - move.clientY);
	map.addEventListener("pointermove", pan);
	map.addEventListener("lostpointercapture", () => map.removeEventListener("pointermove", pan), {
		once: true,
	});
});

function zoomMap(delta: number) {
	const map = required<HTMLElement>(".map-scroll");
	const centerX = (map.scrollLeft + map.clientWidth / 2) / map.scrollWidth;
	const centerY = (map.scrollTop + map.clientHeight / 2) / map.scrollHeight;
	v.zoom = Math.min(2, Math.max(1, v.zoom + delta));
	draw();
	const next = required<HTMLElement>(".map-scroll");
	next.scrollTo(
		centerX * next.scrollWidth - next.clientWidth / 2,
		centerY * next.scrollHeight - next.clientHeight / 2,
	);
}

function onClick(event: MouseEvent) {
	const b = (event.target as Element | null)?.closest?.("button");
	if (!b) {
		return;
	}
	if (b.disabled) {
		playUiSound(v.sound, "locked");
		return;
	}
	const d = b.dataset;
	if (d.tab) {
		const next = d.tab as MainTab;
		if (["cultivator", "bag", "map", "secret", "heaven"].includes(next)) {
			switchTab(next);
		}
	} else if (d.charSub) {
		const next = d.charSub as CharSubTab;
		if (next === "gear" || next === "stats" || next === "potential" || next === "skills") {
			v.charSub = next;
			playUiSound(v.sound, "tab");
			draw(".panel-scroll");
		}
	} else if (d.socialTab) {
		const next = d.socialTab as SocialTab;
		if (next === "npcs" || next === "chronicle" || next === "rank") {
			v.socialTab = next;
			playUiSound(v.sound, "tab");
			draw(".panel-scroll");
		}
	} else if (d.bagPane) {
		v.bagEquipment = d.bagPane === "gear";
		playUiSound(v.sound, "tab");
		draw();
	} else if ("clearFilter" in d) {
		v.bagSearch = "";
		v.bagFilter = "all";
		v.bagSelected = "";
		draw(".bag-grid");
	} else if (d.slot) {
		v.slot = d.slot;
		playUiSound(v.sound, "click");
		draw();
		if (v.compact || v.tab === "bag") {
			openPanel("slot");
		}
	} else if (d.bagSelect) {
		v.bagSelected = d.bagSelect;
		playUiSound(v.sound, "click");
		draw();
		if (v.compact) {
			openPanel("item");
		}
	} else if (d.bagFilter) {
		const f = d.bagFilter as BagFilter;
		if (["all", "gear", "pill", "material", "special"].includes(f)) {
			v.bagFilter = f;
			v.bagSelected = "";
			playUiSound(v.sound, "tab");
			draw(".bag-grid");
		}
	} else if (d.previewCycle) {
		const slot = state.cultivator.equipmentSlots.find((s) => s.slot === d.previewCycle);
		if (slot) {
			const nextMode = nextPreviewMode(effectiveAppearance(slot, v));
			v.preview[slot.slot] = nextMode;
			if (v.overlay === "slot") {
				closePanel();
			}
			playUiSound(v.sound, "preview");
			draw();
		}
	} else if (d.previewGear) {
		const [slotKey, modeRaw] = d.previewGear.split(":");
		const mode: PreviewMode = modeRaw === "alt" ? "alt" : "base";
		if (slotKey) {
			v.preview[slotKey] = mode;
			if (v.overlay === "item") {
				closePanel();
			}
			if (v.narrow) {
				v.bagEquipment = true;
			}
			v.slot = slotKey;
			playUiSound(v.sound, "preview");
			draw();
			toast("Đang thử ngoại hình (không đổi chỉ số thật).");
		}
	} else if ("previewReset" in d) {
		if (v.overlay === "slot") {
			closePanel();
		}
		v.preview = {};
		v.aura = "auto";
		playUiSound(v.sound, "click");
		draw();
		toast("Đã khôi phục ngoại hình đang mặc.");
	} else if (d.confirmSellGear) {
		const gid = Number(d.confirmSellGear);
		const g = state.cultivator.looseGear.find((item) => item.id === gid);
		if (g) {
			playUiSound(v.sound, "click");
			openConfirm({
				title: "Xác nhận bán trang bị",
				body: `Bán ${g.name} để nhận ${fmtNum(g.sellPrice)} linh thạch? Thao tác không thể hoàn tác.`,
				confirmLabel: `Bán (+${fmtNum(g.sellPrice)} LT)`,
				danger: false,
				action: "sell_gear",
				gearId: g.id,
			});
		}
	} else if (d.confirmSellItem) {
		const it = state.cultivator.bag.items.find((item) => item.key === d.confirmSellItem);
		if (it && it.canSell) {
			const earned = it.sellPrice * it.count;
			playUiSound(v.sound, "click");
			openConfirm({
				title: "Xác nhận bán vật phẩm",
				body: `Bán hết ${fmtNum(it.count)} × ${it.name} để nhận ${fmtNum(earned)} linh thạch?`,
				confirmLabel: `Bán hết (+${fmtNum(earned)} LT)`,
				danger: false,
				action: "sell_item",
				item: it.key,
				count: it.count,
			});
		}
	} else if (d.confirmDiscardItem) {
		const it = state.cultivator.bag.items.find((item) => item.key === d.confirmDiscardItem);
		if (it?.canDiscard) {
			playUiSound(v.sound, "click");
			openConfirm({
				title: "Xác nhận vứt vật phẩm",
				body: `Vứt hết ${fmtNum(it.count)} × ${it.name}? Vật phẩm sẽ mất vĩnh viễn và không nhận linh thạch.`,
				confirmLabel: "Vứt hết",
				danger: true,
				action: "discard_item",
				item: it.key,
				count: it.count,
			});
		}
	} else if ("confirmOk" in d) {
		const c = v.confirm;
		if (c) {
			playUiSound(v.sound, "click");
			closePanel(true);
			if (c.item && state.cultivator.bag.items.find((it) => it.key === c.item)?.count !== c.count) {
				toast("Số lượng đã thay đổi. Hãy chọn lại vật phẩm.");
				return;
			}
			void act(c.action, { gearId: c.gearId, item: c.item });
		}
	} else if ("soundToggle" in d) {
		v.sound = !v.sound;
		try {
			window.localStorage.setItem("xianxia-sound", v.sound ? "on" : "off");
		} catch {
			// Bỏ qua nếu trình duyệt chặn localStorage
		}
		if (v.sound) {
			playUiSound(true, "click");
		}
		draw();
		toast(v.sound ? "Đã bật tiếng click." : "Đã tắt tiếng click.");
	} else if (d.demoLevel) {
		const lvl = Number(d.demoLevel);
		if ([1, 7, 15, 16].includes(lvl)) {
			v.demoLevel = lvl;
			playUiSound(v.sound, "click");
			closePanel(true);
			void fetchState(true);
		}
	} else if (d.open) {
		playUiSound(v.sound, "click");
		openPanel(d.open);
	} else if ("close" in d) {
		playUiSound(v.sound, "click");
		closePanel();
	} else if ("scenery" in d) {
		detailed = !detailed;
		try {
			window.localStorage.setItem("xianxia-scenery", detailed ? "detailed" : "simple");
		} catch {
			// Giữ lựa chọn cho phiên chơi hiện tại.
		}
		applyScenery();
		playUiSound(v.sound, "click");
		draw();
		sheet.querySelector<HTMLButtonElement>("[data-scenery]")?.focus({ preventScroll: true });
	} else if (d.motion) {
		v.motion = d.motion === "reduced" ? "reduced" : "animated";
		try {
			window.localStorage.setItem("xianxia-motion", v.motion);
		} catch {
			// Bỏ qua nếu trình duyệt chặn localStorage
		}
		applyMotion(v.motion);
		playUiSound(v.sound, "click");
		drawSheet();
		toast(v.motion === "animated" ? "Đã bật chuyển động." : "Đã giảm chuyển động.");
	} else if ("refresh" in d) {
		playUiSound(v.sound, "click");
		closePanel(true);
		void fetchState(true);
	} else if ("reconnect" in d) {
		window.location.reload();
	} else if (d.action) {
		if (v.overlay === "item" || v.overlay === "slot" || v.overlay === "lure") {
			closePanel(true);
		}
		const sfx =
			d.action === "wear_gear" || d.action === "take_off_gear"
				? "equip"
				: d.action === "upgrade_gear" || d.action === "upgrade_slot" || d.action === "repair_gear"
					? "upgrade"
					: d.action === "use_item" || d.action === "load_lure"
						? "pill"
						: d.action === "sell_gear" || d.action === "sell_item"
							? "coin"
							: "click";
		playUiSound(v.sound, sfx);
		void act(d.action, {
			item: d.item,
			stat: d.stat,
			eventId: d.id,
			gearId: d.gearId ? Number(d.gearId) : undefined,
			slot: d.slotTarget,
		});
	} else if (d.zoom) {
		zoomMap(Number(d.zoom));
	} else if (d.place) {
		v.place = d.place;
		playUiSound(v.sound, "click");
		draw();
		openPanel("place");
	} else if (d.chronicle) {
		scope = d.chronicle === "mine" ? "mine" : "all";
		playUiSound(v.sound, "tab");
		draw();
	} else if (d.npcSelect) {
		npcId = d.npcSelect;
		playUiSound(v.sound, "click");
		draw();
	}
}

root.addEventListener("input", (event) => {
	const target = (event.target as Element).closest<HTMLInputElement>("input[data-bag-search]");
	if (target) {
		v.bagSearch = target.value;
		v.bagSelected = "";
		// Giữ nguyên ô tìm kiếm để bộ gõ tiếng Việt và bàn phím ảo không mất tiêu điểm.
		required<HTMLElement>(".bag-results").innerHTML = bagResults(state, v);
	}
});

root.addEventListener("change", (event) => {
	const target = (event.target as Element).closest("select");
	if (target?.matches("[data-npc-picker]")) {
		npcId = target.value;
		playUiSound(v.sound, "click");
		draw(".panel-scroll");
	}
	if (target?.matches("[data-filter-picker]")) {
		v.bagFilter = target.value as BagFilter;
		v.bagSelected = "";
		playUiSound(v.sound, "click");
		draw(".bag-grid");
	}
	if (target?.matches("[data-aura-choice]")) {
		const choice = target.value as AuraChoice;
		if (AURA_OPTIONS.some(([key]) => key === choice)) {
			v.aura = choice;
			playUiSound(v.sound, "preview");
			draw();
		}
	}
	if (target?.matches("[data-bag-sort]")) {
		const sort = target.value as BagSort;
		if (["grade", "type", "count", "name"].includes(sort)) {
			v.bagSort = sort;
			playUiSound(v.sound, "click");
			draw(".bag-grid");
		}
	}
});

// HTML5 Drag & Drop: kéo trang bị từ kho vào ô mặc, hoặc kéo từ ô mặc ra kho để tháo.
document.addEventListener("dragstart", (event) => {
	const el = (event.target as Element | null)?.closest?.<HTMLElement>("[draggable='true']");
	if (!el) {
		return;
	}
	if (el.dataset.dragGear && el.dataset.dragSlot) {
		dragPayload = {
			kind: "gear",
			gearId: Number(el.dataset.dragGear),
			slot: el.dataset.dragSlot,
		};
		event.dataTransfer?.setData("text/plain", `gear:${dragPayload.gearId}`);
	} else if (el.dataset.dragEquipped) {
		dragPayload = { kind: "equipped", slot: el.dataset.dragEquipped };
		event.dataTransfer?.setData("text/plain", `equipped:${dragPayload.slot}`);
	}
});

document.addEventListener("dragover", (event) => {
	if (!dragPayload) {
		return;
	}
	const target = event.target as Element | null;
	const dropSlot = target?.closest?.<HTMLElement>("[data-drop-slot]");
	const dropBag = target?.closest?.<HTMLElement>("[data-drop-bag]");
	if (dragPayload.kind === "gear" && dropSlot && dropSlot.dataset.dropSlot === dragPayload.slot) {
		event.preventDefault();
		dropSlot.classList.add("drop-valid");
	} else if (dragPayload.kind === "equipped" && dropBag) {
		event.preventDefault();
		dropBag.classList.add("drop-valid");
	}
});

document.addEventListener("dragleave", (event) => {
	const target = (event.target as Element | null)?.closest?.<HTMLElement>(".drop-valid");
	if (target) {
		target.classList.remove("drop-valid");
	}
});

document.addEventListener("drop", (event) => {
	document.querySelectorAll(".drop-valid").forEach((el) => el.classList.remove("drop-valid"));
	if (!dragPayload) {
		return;
	}
	const payload = dragPayload;
	dragPayload = null;
	const target = event.target as Element | null;
	const dropSlot = target?.closest?.<HTMLElement>("[data-drop-slot]");
	const dropBag = target?.closest?.<HTMLElement>("[data-drop-bag]");
	if (payload.kind === "gear" && dropSlot && dropSlot.dataset.dropSlot === payload.slot) {
		event.preventDefault();
		playUiSound(v.sound, "click");
		void act("wear_gear", { gearId: payload.gearId });
	} else if (payload.kind === "equipped" && dropBag) {
		event.preventDefault();
		playUiSound(v.sound, "click");
		void act("take_off_gear", { slot: payload.slot });
	}
});

document.addEventListener("dragend", () => {
	dragPayload = null;
	document.querySelectorAll(".drop-valid").forEach((el) => el.classList.remove("drop-valid"));
});

function onKeyDown(event: KeyboardEvent) {
	if (!state) {
		return;
	}
	const target = event.target as HTMLElement | null;
	if (
		target &&
		(target.tagName === "INPUT" ||
			target.tagName === "TEXTAREA" ||
			target.tagName === "SELECT" ||
			target.isContentEditable)
	) {
		if (event.key === "Escape") {
			target.blur();
		}
		return;
	}
	if (event.metaKey || event.ctrlKey || event.altKey) {
		return;
	}
	if (event.key === "Escape") {
		if (v.overlay) {
			event.preventDefault();
			playUiSound(v.sound, "click");
			closePanel();
		}
		return;
	}
	const tabMap: Record<string, MainTab> = {
		"1": "cultivator",
		"2": "bag",
		"3": "map",
		"4": "secret",
		"5": "heaven",
	};
	const targetTab = tabMap[event.key];
	if (targetTab) {
		event.preventDefault();
		switchTab(targetTab);
	}
}

document.addEventListener("click", onClick);
document.addEventListener("keydown", onKeyDown);
sheet.addEventListener("cancel", (e) => {
	e.preventDefault();
	closePanel();
});
sheet.addEventListener("click", (e) => {
	if (e.target === sheet) {
		closePanel();
	}
});
document.addEventListener(
	"error",
	(e) => {
		const el = e.target as HTMLImageElement | null;
		if (el?.tagName !== "IMG") {
			return;
		}
		if (el.dataset.fallback) {
			el.src = el.dataset.fallback;
			delete el.dataset.fallback;
		} else if (el.matches(".portrait .actor.base")) {
			el.parentElement?.classList.add("missing-base");
			el.classList.remove("base");
			el.classList.add("substitute");
			el.src = state.assets.ui.profile;
		} else {
			el.style.visibility = "hidden";
		}
	},
	true,
);

function tick() {
	if (!state || document.hidden) {
		return;
	}
	const before = v.now;
	v.now = state.now + performance.now() - synced;
	if (Math.floor(before / 60_000) !== Math.floor(v.now / 60_000)) {
		const stage = root.querySelector("main");
		if (stage) {
			Object.assign(stage.dataset, skyAt(v.now));
		}
	}
	const expired = state.world.secretRealms.filter(
		(e) => e.expiresAt <= v.now && e.expiresAt > before,
	);
	if (expired.length) {
		recentlyClosed = [...expired, ...recentlyClosed];
		draw();
		if (auth.mode === "live") {
			void fetchState();
		}
	}
	document.querySelectorAll<HTMLTimeElement>("time[data-until]").forEach((el) => {
		const t = Math.max(0, Math.ceil((Number(el.dataset.until) - v.now) / 1000));
		el.textContent =
			String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
	});
}

async function boot() {
	auth = await connectDiscordActivity();
	await fetchState();
	window.setInterval(tick, 1000);
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) {
			tick();
			if (auth.mode === "live") {
				void fetchState();
			}
		}
	});
	if (auth.mode === "live") {
		window.setInterval(() => {
			if (!document.hidden) {
				void fetchState();
			}
		}, 30_000);
	}
}
void boot();
