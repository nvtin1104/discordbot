import { connectDiscordActivity } from "./discord.ts";
import type { ActivityAuth } from "./discord.ts";
import {
	frame,
	characterHub,
	world,
	secrets,
	placeDetail,
	selection,
	bar,
	esc,
	fmtNum,
	nameOf,
	img,
} from "./game.ts";
import type { CharTab, Game, Gate, MotionMode, SocialTab, View } from "./game.ts";
import { charStats, charGear, charSkills, charBag, socialHub } from "./details.ts";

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

const initialMotion: MotionMode =
	window.localStorage.getItem("xianxia-motion") === "reduced" ? "reduced" : "animated";

const v: View = {
	charTab: "stats",
	socialTab: "npcs",
	slot: "ao",
	place: "",
	overlay: "",
	motion: initialMotion,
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
const back: Array<string> = [];

function applyMotion(motion: MotionMode) {
	document.documentElement.dataset.motion = motion;
}
applyMotion(v.motion);

function toast(message: string) {
	const el = document.createElement("div");
	el.textContent = message;
	toasts.replaceChildren(el);
	window.setTimeout(() => el.remove(), 3500);
}

function contents(): [string, string] {
	const w = state.world,
		a = state.assets,
		{ place, vein } = selection(state, v);
	switch (v.overlay) {
		case "character": {
			const right =
				v.charTab === "stats"
					? charStats(state, v.busy)
					: v.charTab === "gear"
						? charGear(state, v)
						: v.charTab === "skills"
							? charSkills(state)
							: charBag(state);
			return ["Hồ sơ tu sĩ", characterHub(state, v, right)];
		}
		case "secret": {
			const gates = [
				...state.world.secretRealms.filter((e) => e.expiresAt > v.now),
				...recentlyClosed,
			];
			return ["Bí cảnh", secrets(state, v, gates)];
		}
		case "social":
			return ["Đạo hữu & Thiên Đạo", socialHub(state, v.socialTab, npcId, scope)];
		case "place":
			return [place.region, placeDetail(state, v)];
		case "locations":
			return [
				"Địa điểm",
				`<div class="places">${w.locations
					.map((p) => {
						const m = w.veins.find((x) => x.item === p.item) ?? w.veins[0];
						return `<button class="${!m.unlocked ? "locked" : ""}" data-place="${p.id}">
							${img(a.thumbs[p.id])}
							<b>${esc(p.region)}</b>
							<small>${m.unlocked ? esc(p.title) : `Mở ở cấp ${m.level}`}</small>
						</button>`;
					})
					.join("")}</div>`,
			];
		case "scene":
			return [
				place.title,
				`<article class="scene">
					${img(a.scenes[place.id], "", place.region)}
					<p>${esc(place.description)}</p>
					<div class="scene-vein">
						<strong>${esc(vein.name)}</strong>
						<small>${nameOf(vein.itemLabel)} × ${vein.count} · Đan phương: ${nameOf(vein.pillLabel)} · Khí phổ: ${nameOf(vein.toolLabel)}</small>
					</div>
				</article>`,
			];
		case "levels":
			return [
				"Tiến độ thế giới",
				`<div class="world-summary">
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
					<button class="outline" data-open="levels">Cấp thế giới</button>
					<button class="outline" data-motion="${v.motion === "animated" ? "reduced" : "animated"}">Chuyển động: ${v.motion === "animated" ? "Bật" : "Giảm"}</button>
					<button class="outline" data-refresh>Đồng bộ lại</button>
					<button class="outline" data-reconnect>Kết nối lại</button>
				</div>`,
			];
	}
}

function drawSheet() {
	if (!v.overlay) {
		if (sheet.open) {
			sheet.close();
		}
		return;
	}
	const [title, body] = contents(),
		prev = sheet.querySelector(".sheet-body")?.scrollTop ?? 0;
	sheet.setAttribute("data-page", v.overlay);
	sheet.innerHTML = `<header><h2 id="sheet-title">${esc(title)}</h2><button aria-label="Đóng" data-close>×</button></header><div class="sheet-body">${body}</div>`;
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

function closePanel(all = false) {
	if (all) {
		back.length = 0;
	}
	v.overlay = back.pop() ?? "";
	drawSheet();
}

function draw() {
	if (!state) {
		return;
	}
	const active = document.activeElement;
	const key =
		active?.tagName === "BUTTON"
			? [...active.attributes].find((a) => a.name.startsWith("data-"))
			: null;
	const body = world(state, v);
	root.innerHTML = frame(state, v, body);
	drawSheet();
	if (key) {
		(sheet.open ? sheet : root)
			.querySelector<HTMLButtonElement>(`[${key.name}="${CSS.escape(key.value)}"]`)
			?.focus({ preventScroll: true });
	}
}

function install(next: Game) {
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
				: "/api/activity/state?demo=1&level=7",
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
		install(next);
		draw();
		if (loud) {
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
			root.innerHTML = `<div class="loading-screen">${esc(error)} <button data-reconnect class="outline">Thử lại</button></div>`;
		}
	}
}

function simulate(action: string, d: DOMStringMap) {
	const w = state.world,
		c = state.cultivator,
		h = w.harvest;
	if (action === "join_secret_realm") {
		const gate = w.secretRealms.find((r) => r.id === d.id);
		if (!gate || gate.joined || gate.expiresAt <= v.now) {
			return;
		}
		gate.participants++;
		gate.joined = true;
		toast("Đã tiến vào bí cảnh.");
	} else if (action === "raise_stat") {
		const attr = c.attributes.find((a: { key: string }) => a.key === d.stat);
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
	} else {
		const claim = action === "claim_resonance";
		const vein = w.veins.find((m) => m.item === (claim ? h.item : d.item));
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
		const row = c.bag.items.find((i: { key: string }) => i.key === vein.item);
		if (row) {
			row.count += count;
		} else {
			c.bag.items.push({
				key: vein.item,
				name: vein.itemLabel,
				count,
				note: "Nguyên liệu linh mạch",
			});
		}
		toast("Đã nhận " + count + " × " + vein.itemLabel);
	}
	draw();
}

async function act(action: string, d: DOMStringMap) {
	if (v.busy) {
		return;
	}
	if (auth.mode === "demo") {
		simulate(action, d);
		return;
	}
	if (v.offline) {
		await fetchState(true);
		return;
	}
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
				payload: { item: d.item, stat: d.stat, eventId: d.id },
			}),
			signal: AbortSignal.timeout(12_000),
		});
		const data = await res.json<{ state?: Game; message?: string; error?: string }>();
		if (data.state) {
			install(data.state);
		} else {
			v.offline = true;
		}
		toast(data.message ?? data.error ?? "Không thể thực hiện.");
	} catch {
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

function onClick(event: MouseEvent) {
	const b = (event.target as Element | null)?.closest?.("button");
	if (!b || b.disabled) {
		return;
	}
	const d = b.dataset;
	if (d.charTab) {
		const next = d.charTab as CharTab;
		if (next === "stats" || next === "gear" || next === "skills" || next === "bag") {
			v.charTab = next;
		}
		if (d.open) {
			openPanel(d.open);
		} else {
			drawSheet();
		}
	} else if (d.socialTab) {
		const next = d.socialTab as SocialTab;
		if (next === "npcs" || next === "chronicle" || next === "rank") {
			v.socialTab = next;
		}
		if (d.open) {
			openPanel(d.open);
		} else {
			drawSheet();
		}
	} else if (d.open) {
		openPanel(d.open);
	} else if ("close" in d) {
		closePanel();
	} else if (d.motion) {
		v.motion = d.motion === "reduced" ? "reduced" : "animated";
		try {
			window.localStorage.setItem("xianxia-motion", v.motion);
		} catch {
			// Bỏ qua nếu trình duyệt chặn localStorage
		}
		applyMotion(v.motion);
		drawSheet();
		toast(v.motion === "animated" ? "Đã bật chuyển động Chibi Pixel." : "Đã giảm chuyển động.");
	} else if ("refresh" in d) {
		closePanel(true);
		void fetchState(true);
	} else if ("reconnect" in d) {
		window.location.reload();
	} else if (d.action) {
		void act(d.action, d);
	} else if (d.slot) {
		v.slot = d.slot;
		drawSheet();
	} else if (d.place) {
		v.place = d.place;
		draw();
		openPanel("place");
	} else if (d.chronicle) {
		scope = d.chronicle === "mine" ? "mine" : "all";
		drawSheet();
	} else if (d.npcSelect) {
		npcId = d.npcSelect;
		drawSheet();
	}
}

document.addEventListener("click", onClick);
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
