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
export type Slot = {
	slot: string;
	name: string;
	slotLevel: number;
	icon: string;
	equipped: null | {
		name: string;
		model?: string | null;
		unique?: boolean;
		hiddenStat?: { name: string; note: string } | null;
		grade: number;
		gradeName: string;
		level: number;
		broken: boolean;
		durability: number;
		maxDurability: number;
		bonuses: Record<string, number>;
	};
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
type Cultivator = Omit<Sample["cultivator"], "equipmentSlots" | "debuffs" | "furnace" | "bag"> & {
	equipmentSlots: Array<Slot>;
	debuffs: Array<{ name: string; detail: string }>;
	furnace: Sample["cultivator"]["furnace"] | null;
	bag: {
		capacity: number;
		used: number;
		items: Array<{ key: string; name: string; note: string; count: number }>;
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
export type MotionMode = "animated" | "reduced";
export type CharTab = "stats" | "gear" | "skills" | "bag";
export type SocialTab = "npcs" | "chronicle" | "rank";
export type View = {
	charTab: CharTab;
	socialTab: SocialTab;
	slot: string;
	place: string;
	overlay: string;
	motion: MotionMode;
	busy: boolean;
	now: number;
	offline: boolean;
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
	esc(s.replaceAll(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").trim());
export const img = (src: string, cls = "", alt = "") =>
	`<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" draggable="false">`;
export const bar = (value: number, label: string, cls = "") =>
	`<div class="meter ${cls}" role="meter" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(value * 100)}"><i style="width:${Math.min(100, Math.max(0, value * 100))}%"></i></div>`;

const layers = ["phi_kiem", "ao", "giay", "dai", "vu_khi", "mu", "tui", "ngoc", "nhan"];
const slotsOf = (s: Game) =>
	Object.fromEntries(s.cultivator.equipmentSlots.map((slot) => [slot.slot, slot]));
const alternative = (slot: Slot) =>
	!!slot.equipped &&
	(slot.equipped.grade >= 3 || /ma_|huyet|xich_/.test(slot.equipped.model ?? ""));

export function iconFor(s: Game, slot: Slot, cls = "") {
	const alt = alternative(slot);
	if (!alt) {
		return img(slot.icon, cls);
	}
	if (slot.slot === "phi_kiem") {
		return img(s.assets.variant.kiem, cls);
	}
	if (slot.slot === "giay") {
		return img(s.assets.variant.giay, cls);
	}
	return img(slot.icon, cls + " tinted");
}

function portrait(s: Game) {
	const slots = slotsOf(s),
		a = s.assets;
	const bodyLayers = layers
		.filter((key) => key !== "phi_kiem")
		.map((key) => {
			const slot = slots[key];
			if (!slot.equipped) {
				return "";
			}
			const alt = alternative(slot);
			const fallback = alt ? ` data-fallback="${esc(a.layers[key])}"` : "";
			return `<img class="actor ${key}" src="${esc(alt ? a.alt[key] : a.layers[key])}"${fallback} alt="" draggable="false">`;
		})
		.join("");
	const swordSlot = slots.phi_kiem;
	const swordAlt = swordSlot?.equipped ? alternative(swordSlot) : false;
	const swordLayer = swordSlot?.equipped
		? `<img class="actor phi_kiem" src="${esc(swordAlt ? a.alt.phi_kiem : a.layers.phi_kiem)}"${swordAlt ? ` data-fallback="${esc(a.layers.phi_kiem)}"` : ""} alt="" draggable="false">`
		: "";
	return `<div class="portrait">
 <i class="aura ${esc(s.cultivator.technique.element ?? "vo")}" style="--turn:${(s.cultivator.realm % 4) * 90}deg"></i>
 ${swordLayer}
 <div class="portrait-body">
  ${img(a.layers.base, "actor base")}
  ${bodyLayers}
 </div>
</div>`;
}

export function selection(s: Game, v: View) {
	const w = s.world,
		place = w.locations.find((p) => p.id === v.place) ?? w.locations[0];
	return { place, vein: w.veins.find((m) => m.item === place.item) ?? w.veins[0] };
}

export function timer(r: Gate, now: number) {
	const t = Math.ceil(Math.max(0, r.expiresAt - now) / 1000);
	return [Math.floor(t / 60), t % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function frame(s: Game, v: View, body: string) {
	const c = s.cultivator,
		a = s.assets,
		w = s.world,
		h = w.harvest,
		hasGate = w.secretRealms.some((r) => r.expiresAt > v.now && !r.joined);
	const harvestNote =
		h.resonanceReady && !h.bonusClaimed
			? "Nhận cộng hưởng"
			: h.done
				? `Cộng hưởng ${h.participants}/${h.goal}`
				: "Linh mạch khả dụng";
	const harvestTarget =
		w.locations.find((p) => {
			const vein = w.veins.find((m) => m.item === p.item);
			return vein && (h.item ? vein.item === h.item : vein.canHarvest);
		}) ?? w.locations[0];

	return `<main class="page overworld">${body}</main>
 <div class="hud-top-right">
  <div class="hud-tools">
   <button class="hud-circle-sm" data-refresh aria-label="Đồng bộ" title="Đồng bộ" ${v.busy ? "disabled" : ""}>↻</button>
   <button class="hud-circle-sm ${v.offline ? "offline" : ""}" data-open="menu" aria-label="Cài đặt" title="Cài đặt">⚙</button>
  </div>
  <button class="task-box ${h.resonanceReady && !h.bonusClaimed ? "ready" : ""}" data-place="${esc(harvestTarget.id)}" title="Mở linh mạch">
   <span class="task-head">Linh Mạch</span>
   <span class="task-body">${esc(harvestNote)}</span>
  </button>
 </div>

 <aside class="hud-hero" aria-label="Nhân vật">
  <button class="hero-crest" data-open="character" data-char-tab="stats" title="Mở hồ sơ tu sĩ">
   <span class="hero-avatar"><span class="hero-avatar-clip">${img(a.layers.base)}</span></span>
   <span class="hero-realm-tag">${esc(c.realmTitle)} · T${c.tier}</span>
  </button>
  <div class="hero-cluster">
   <button class="year-ribbon" data-open="levels" title="Tiến độ thế giới">Năm ${w.year} · ${esc(w.name)}</button>
   <div class="currency-line">
    <span class="stone-pill" title="Linh thạch">${img(a.ui.jade, "", "Linh thạch")}${fmtNum(c.points)}</span>
   </div>
   <div class="dual-bar-strip">
    <div class="gauge-slot qi-gauge" title="Linh khí ${fmtNum(c.currentQi)} / ${fmtNum(c.neededQi)}">
     <i style="width:${Math.min(100, Math.max(0, c.qiProgress * 100))}%"></i>
     <span>${c.full ? "Viên mãn" : `${Math.round(c.qiProgress * 100)}%`}</span>
    </div>
    <div class="gauge-slot will-gauge" title="Tinh lực ${fmtNum(c.will.now)} / ${fmtNum(c.will.max)}">
     <i style="width:${Math.min(100, Math.max(0, c.will.ratio * 100))}%"></i>
     <span>${fmtNum(c.will.now)}/${fmtNum(c.will.max)}</span>
    </div>
   </div>
  </div>
 </aside>

 <nav class="hud-dock" aria-label="Menu tương tác">
  <button class="medallion" data-open="character" data-char-tab="stats">
   <span class="medallion-ring">${img(a.ui.profile)}</span>
   <b>Hồ sơ</b>
  </button>
  <button class="medallion" data-open="character" data-char-tab="gear">
   <span class="medallion-ring">${img(a.ui.loadout)}</span>
   <b>Trang bị</b>
  </button>
  <button class="medallion" data-open="character" data-char-tab="bag">
   <span class="medallion-ring">${img(a.ui.furnace)}</span>
   <b>Túi đồ</b>
  </button>
  <button class="medallion" data-open="social" data-social-tab="npcs">
   <span class="medallion-ring">${img(a.ui.social)}</span>
   <b>Đạo hữu</b>
  </button>
  <button class="medallion" data-open="secret">
   <span class="medallion-ring">${img(a.ui.secret)}${hasGate ? '<i class="signal"></i>' : ""}</span>
   <b>Bí cảnh</b>
  </button>
  <button class="medallion" data-open="locations">
   <span class="medallion-ring">${img(a.ui.world)}</span>
   <b>Địa điểm</b>
  </button>
 </nav>`;
}

export function world(s: Game, v: View) {
	const w = s.world,
		{ place } = selection(s, v),
		gate = w.secretRealms.find((r) => r.expiresAt > v.now);
	return `<div class="overworld-canvas">
 ${img(s.assets.art.worldMap, "overworld-bg", "Bản đồ sơn hà")}
 <div class="overworld-vignette" aria-hidden="true"></div>
 ${w.locations
		.map((p) => {
			const m = w.veins.find((vein) => vein.item === p.item) ?? w.veins[0],
				on = p.id === place.id;
			return `<button class="pin ${!m.unlocked ? "locked" : ""} ${on ? "active" : ""}" style="left:${p.x}%;top:${p.y}%" aria-pressed="${on}" data-place="${p.id}" aria-label="${esc(p.region)}" title="${esc(p.region)}">
 ${on && m.unlocked ? `<span class="pin-avatar">${img(s.assets.layers.base)}</span>` : !m.unlocked ? '<i class="lock"></i>' : '<i class="pin-seal"></i>'}
 <span class="pin-label">${esc(p.region)}${!m.unlocked ? ` · C${m.level}` : ""}</span></button>`;
		})
		.join("")}
 ${gate ? `<button class="portal" data-open="secret">${img(s.assets.ui.gate)}<b>Bí cảnh · <time data-until="${gate.expiresAt}">${timer(gate, v.now)}</time></b><span class="paint">${gate.joined ? "Đã vào" : "Tiến vào"}</span></button>` : ""}
</div>`;
}

export function characterHub(s: Game, v: View, rightBody: string) {
	const c = s.cultivator;
	const tabs: Array<[CharTab, string]> = [
		["stats", "Thuộc tính"],
		["gear", "Trang bị"],
		["skills", "Công pháp"],
		["bag", "Túi đồ"],
	];
	return `<div class="bh-modal">
 <aside class="bh-rail" role="tablist" aria-label="Mục nhân vật">
  ${tabs.map(([id, label]) => `<button role="tab" class="bh-tab" data-char-tab="${id}" aria-selected="${v.charTab === id}">${esc(label)}</button>`).join("")}
 </aside>
 <section class="bh-stage" style="--sanctum-bg:url('${esc(s.assets.art.sanctumBg)}')">
  <div class="bh-figure">${portrait(s)}</div>
  <div class="bh-caption">
   <h3>${esc(s.user.name)}</h3>
   <div class="bh-sub">${esc(c.realmTitle)} · Tầng ${c.tier}</div>
   <div class="bh-power">Chiến lực <b>${fmtNum(c.combat.power)}</b></div>
  </div>
 </section>
 <section class="bh-body">${rightBody}</section>
</div>`;
}

export function placeDetail(s: Game, v: View) {
	const { place: p, vein: m } = selection(s, v),
		h = s.world.harvest;
	let label = "Khai thác";
	if (!m.unlocked) {
		label = "Mở ở cấp " + m.level;
	} else if (h.done) {
		label = m.harvested ? "Đã khai thác" : "Đã dùng lượt hôm nay";
	} else if (!h.active) {
		label = "Cần tu luyện hôm nay";
	}
	const ready = h.resonanceReady && !h.bonusClaimed;
	return `<div class="region-detail">
 ${img(s.assets.thumbs[p.id], "panorama")}
 <div class="region-head">
  <div>
   <h2>${esc(p.region)}</h2>
   <small>${esc(p.title)}</small>
  </div>
  <button class="outline" data-open="scene">Ngắm cảnh</button>
 </div>
 <div class="region-vein">
  <div class="yield">${img(m.icon)} <span><strong>${esc(m.name)}</strong><small>${nameOf(m.itemLabel)} × ${m.count} · Trong túi ${m.stock}</small></span></div>
  <div class="progress-line">Cộng hưởng ${h.participants}/${h.goal}
   <span aria-hidden="true">${Array.from({ length: h.goal }, (_, i) => `<i class="${i < h.participants ? "lit" : ""}"></i>`).join("")}</span>
  </div>
 </div>
 ${ready ? `<button class="paint" data-action="claim_resonance" ${v.busy ? "disabled" : ""}>Nhận cộng hưởng (+1 ${nameOf(h.itemLabel ?? "")})</button>` : `<button class="paint" data-action="harvest_vein" data-item="${m.item}" ${v.busy || !m.canHarvest ? "disabled" : ""}>${label}</button>`}
 ${h.bonusClaimed ? "<small class='region-note'>Đã nhận cộng hưởng hôm nay</small>" : ""}
</div>`;
}

export function secrets(s: Game, v: View, gates: Array<Gate>) {
	return `<section class="cavern">
 <div class="gates">${
		gates.length
			? gates
					.map((r, i) => {
						const closed = r.expiresAt <= v.now;
						return `<article class="event">
 <div class="event-top">
  <h3>Cổng bí cảnh${gates.length > 1 ? " " + (i + 1) : ""}</h3>
  <time data-until="${r.expiresAt}">${timer(r, v.now)}</time>
 </div>
 <p class="event-meta">${r.participants} đạo hữu · ${fmtNum(r.points)} linh thạch · ${fmtNum(r.qi)} linh khí</p>
 ${r.allies.length ? `<small>Trợ lực: ${r.allies.map(esc).join(", ")}</small>` : ""}
 <div class="event-actions">
  <button class="paint" data-action="join_secret_realm" data-id="${esc(r.id)}" ${closed || r.joined || v.busy || v.offline ? "disabled" : ""}>${closed ? "Đã đóng" : r.joined ? "Đã tham gia" : "Tiến vào"}</button>
  ${r.messageUrl && r.messageUrl.startsWith("https://discord.com/channels/") ? `<a class="outline" href="${esc(r.messageUrl)}" target="_blank" rel="noreferrer">Discord ↗</a>` : ""}
 </div>
 </article>`;
					})
					.join("")
			: '<div class="empty-box"><p>Chưa có bí cảnh đang mở.</p><small>Cổng sẽ xuất hiện trên bản đồ khi sự kiện khai mở.</small></div>'
 }
 </div></section>`;
}
