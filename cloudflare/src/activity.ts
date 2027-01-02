import { demoSnapshot } from "../../src/features/activity.js";
import type { createActivity } from "../../src/features/activity.js";

export type ActivitySnapshot = ReturnType<ReturnType<typeof createActivity>["snapshot"]>;
export type ActivityPayload = {
	eventId?: string;
	stat?: string;
	item?: string;
	gearId?: number;
	slot?: string;
	requestId?: string;
};

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const encoder = new TextEncoder();

export type ActivitySession = {
	userId: string;
	guildId: string;
	username: string;
	avatar: string | null;
	exp: number;
};

export type ActivityBotRpc = {
	activityMeta(): Promise<{ applicationId: string; guilds: Array<{ id: string; name: string }> }>;
	activityState(
		guildId: string,
		userId: string,
		meta?: { userName?: string; userAvatar?: string | null },
	): Promise<ActivitySnapshot>;
	activityAction(
		guildId: string,
		userId: string,
		action: string,
		payload?: ActivityPayload,
		meta?: { userName?: string; userAvatar?: string | null },
	): Promise<{ ok: boolean; message: string; state: ActivitySnapshot }>;
};

const jsonHeaders = {
	"Content-Type": "application/json; charset=utf-8",
	"Cache-Control": "no-store",
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "Content-Type, Authorization",
	"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}

/** Tách Application ID từ phần đầu token bot Discord nếu bot chưa kịp READY. */
export function clientIdFromToken(token: string | undefined): string {
	if (!token) {
		return "";
	}
	const first = token.split(".")[0] ?? "";
	if (!first) {
		return "";
	}
	try {
		const padded = first
			.replaceAll("-", "+")
			.replaceAll("_", "/")
			.padEnd(Math.ceil(first.length / 4) * 4, "=");
		const decoded = atob(padded);
		return /^\d{15,22}$/.test(decoded) ? decoded : "";
	} catch {
		return "";
	}
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
	const padded = input
		.replaceAll("-", "+")
		.replaceAll("_", "/")
		.padEnd(Math.ceil(input.length / 4) * 4, "=");
	const binary = atob(padded);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

export async function signSession(session: ActivitySession, secret: string): Promise<string> {
	const payload = toBase64Url(encoder.encode(JSON.stringify(session)));
	const key = await hmacKey(secret);
	const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
	return `${payload}.${toBase64Url(sig)}`;
}

export async function verifySession(
	token: string,
	secret: string,
	now = Date.now(),
): Promise<ActivitySession | null> {
	const parts = token.split(".");
	if (parts.length !== 2) {
		return null;
	}
	const [payload, sig] = parts;
	if (!payload || !sig) {
		return null;
	}
	try {
		const key = await hmacKey(secret);
		const valid = await crypto.subtle.verify(
			"HMAC",
			key,
			fromBase64Url(sig),
			encoder.encode(payload),
		);
		if (!valid) {
			return null;
		}
		const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
		if (!parsed || typeof parsed !== "object") {
			return null;
		}
		const record = parsed as Partial<ActivitySession>;
		if (
			typeof record.userId !== "string" ||
			typeof record.guildId !== "string" ||
			!record.guildId ||
			typeof record.username !== "string" ||
			typeof record.exp !== "number"
		) {
			return null;
		}
		if (record.exp <= now) {
			return null;
		}
		return {
			userId: record.userId,
			guildId: record.guildId,
			username: record.username,
			avatar: typeof record.avatar === "string" ? record.avatar : null,
			exp: record.exp,
		};
	} catch {
		return null;
	}
}

function bearerToken(request: Request): string {
	const header = request.headers.get("Authorization") ?? "";
	return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

function avatarUrl(id: string, avatar: string | null | undefined): string | null {
	if (!avatar) {
		return null;
	}
	return `https://cdn.discordapp.com/avatars/${id}/${avatar}.webp?size=128`;
}

/** Xử lý mọi đường dẫn `/api/activity/*` cho Discord Activity. */
export async function handleActivityApi(
	request: Request,
	env: { DISCORD_TOKEN?: string; DISCORD_CLIENT_SECRET?: string },
	bot: ActivityBotRpc,
): Promise<Response> {
	if (request.method === "OPTIONS") {
		return new Response(null, { status: 204, headers: jsonHeaders });
	}
	const url = new URL(request.url);
	const secret = env.DISCORD_CLIENT_SECRET || env.DISCORD_TOKEN || "";

	if (url.pathname === "/api/activity/config" && request.method === "GET") {
		const meta = await bot.activityMeta();
		const clientId = meta.applicationId || clientIdFromToken(env.DISCORD_TOKEN);
		return json({
			clientId,
			oauthEnabled: Boolean(clientId && env.DISCORD_CLIENT_SECRET),
			previewAvailable: true,
		});
	}

	if (url.pathname === "/api/activity/token" && request.method === "POST") {
		const meta = await bot.activityMeta();
		const clientId = meta.applicationId || clientIdFromToken(env.DISCORD_TOKEN);
		const clientSecret = env.DISCORD_CLIENT_SECRET;
		if (!clientId || !clientSecret) {
			return json({ error: "Thiếu DISCORD_CLIENT_SECRET để xác thực Discord Activity." }, 503);
		}
		const body = (await request.json().catch(() => null)) as {
			code?: unknown;
			guildId?: unknown;
		} | null;
		const code = body && typeof body === "object" && typeof body.code === "string" ? body.code : "";
		if (!code) {
			return json({ error: "Thiếu mã OAuth2 code." }, 400);
		}
		const guildId = body?.guildId;
		if (typeof guildId !== "string" || !meta.guilds.some((g) => g.id === guildId)) {
			return json({ error: "Bot chưa kết nối với máy chủ này." }, 403);
		}

		const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				client_id: clientId,
				client_secret: clientSecret,
				grant_type: "authorization_code",
				code,
			}),
		});
		if (!tokenRes.ok) {
			const detail = await tokenRes.text().catch(() => "");
			return json({ error: "Không đổi được token Discord.", detail }, 502);
		}
		const tokenData = await tokenRes.json<{ access_token?: string }>();
		const accessToken = typeof tokenData?.access_token === "string" ? tokenData.access_token : "";
		if (!accessToken) {
			return json({ error: "Discord không trả về access_token." }, 502);
		}

		const meRes = await fetch("https://discord.com/api/users/@me", {
			headers: { Authorization: `Bearer ${accessToken}` },
		});
		if (!meRes.ok) {
			return json({ error: "Không đọc được thông tin người dùng Discord." }, 502);
		}
		const me = await meRes.json<{
			id?: string;
			global_name?: string;
			username?: string;
			avatar?: string;
		}>();
		const guilds = await fetch("https://discord.com/api/users/@me/guilds?limit=200", {
			headers: { Authorization: `Bearer ${accessToken}` },
		});
		const memberships: unknown = guilds.ok ? await guilds.json() : null;
		if (!Array.isArray(memberships) || !memberships.some((g) => g.id === guildId)) {
			return json({ error: "Không xác nhận được tư cách thành viên." }, 403);
		}
		const userId = typeof me?.id === "string" ? me.id : "";
		if (!userId) {
			return json({ error: "Dữ liệu người dùng không hợp lệ." }, 502);
		}
		const username =
			(typeof me.global_name === "string" && me.global_name) ||
			(typeof me.username === "string" && me.username) ||
			"Đạo hữu";
		const avatar = avatarUrl(userId, typeof me.avatar === "string" ? me.avatar : null);
		const sessionToken = await signSession(
			{ userId, guildId, username, avatar, exp: Date.now() + SESSION_TTL_MS },
			secret,
		);
		return json({
			access_token: accessToken,
			session_token: sessionToken,
			user: { id: userId, name: username, avatar },
		});
	}

	if (url.pathname === "/api/activity/state" && request.method === "GET") {
		if (url.searchParams.get("demo") === "1") {
			return json(demoSnapshot(Date.now(), Number(url.searchParams.get("level"))));
		}
		const token = bearerToken(request);
		const guildId = url.searchParams.get("guild_id") ?? "";
		if (!token || !guildId) {
			return json(demoSnapshot(Date.now()));
		}
		const session = secret ? await verifySession(token, secret) : null;
		if (!session) {
			return json({ error: "Phiên Activity đã hết hạn hoặc không hợp lệ." }, 401);
		}
		if (session.guildId !== guildId) {
			return json({ error: "Phiên thuộc máy chủ khác." }, 403);
		}
		const state = await bot.activityState(guildId, session.userId, {
			userName: session.username,
			userAvatar: session.avatar,
		});
		return json(state);
	}

	if (url.pathname === "/api/activity/action" && request.method === "POST") {
		const token = bearerToken(request);
		const session = token && secret ? await verifySession(token, secret) : null;
		if (!session) {
			return json({ error: "Cần đăng nhập Discord Activity để thực hiện hành động." }, 401);
		}
		const body = (await request.json().catch(() => null)) as {
			guildId?: unknown;
			action?: unknown;
			payload?: {
				eventId?: unknown;
				stat?: unknown;
				item?: unknown;
				gearId?: unknown;
				slot?: unknown;
				requestId?: unknown;
			};
		} | null;
		const guildId =
			body && typeof body === "object" && typeof body.guildId === "string" ? body.guildId : "";
		const action =
			body && typeof body === "object" && typeof body.action === "string" ? body.action : "";
		const payload: ActivityPayload = {};
		for (const key of ["eventId", "stat", "item", "slot", "requestId"] as const) {
			const value = body?.payload?.[key];
			if (typeof value === "string") {
				payload[key] = value;
			}
		}
		if (
			typeof body?.payload?.gearId === "number" &&
			Number.isSafeInteger(body.payload.gearId) &&
			body.payload.gearId > 0
		) {
			payload.gearId = body.payload.gearId;
		}
		if (!guildId || !action) {
			return json({ error: "Thiếu guildId hoặc action." }, 400);
		}
		if (session.guildId !== guildId) {
			return json({ error: "Phiên thuộc máy chủ khác." }, 403);
		}
		const result = await bot.activityAction(guildId, session.userId, action, payload, {
			userName: session.username,
			userAvatar: session.avatar,
		});
		return json(result, result.ok ? 200 : 400);
	}

	return json({ error: "Not found" }, 404);
}
