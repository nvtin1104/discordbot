import { DiscordSDK } from "@discord/embedded-app-sdk";

export type ActivityAuth =
	| {
			mode: "live";
			guildId: string;
			sessionToken: string;
			user: { id: string; name: string; avatar: string | null };
	  }
	| {
			mode: "demo";
			reason: string;
	  };

function isDiscordFrame(): boolean {
	const params = new URLSearchParams(window.location.search);
	return params.has("frame_id") && params.has("instance_id");
}

/**
 * Khởi tạo kết nối Discord Embedded App SDK nếu đang chạy trong Discord Activity.
 * Khi mở trực tiếp trên trình duyệt (hoặc chưa cấu hình OAuth secret), tự chuyển sang chế độ xem trước.
 */
export async function connectDiscordActivity(): Promise<ActivityAuth> {
	const params = new URLSearchParams(window.location.search);
	if (params.get("demo") === "1" || !isDiscordFrame()) {
		return { mode: "demo", reason: "Xem trước trên trình duyệt" };
	}

	try {
		const configRes = await fetch("/api/activity/config");
		if (!configRes.ok) {
			return { mode: "demo", reason: "Không tải được cấu hình Activity" };
		}
		const cfg = await configRes.json<{ clientId: string; oauthEnabled: boolean }>();
		if (!cfg?.clientId || !cfg?.oauthEnabled) {
			return { mode: "demo", reason: "Chưa bật OAuth2 (thiếu DISCORD_CLIENT_SECRET)" };
		}

		const sdk = new DiscordSDK(cfg.clientId);
		await sdk.ready();
		const guildId = sdk.guildId;
		if (!guildId) {
			return { mode: "demo", reason: "Hãy mở Activity trong máy chủ Discord" };
		}

		const { code } = await sdk.commands.authorize({
			client_id: cfg.clientId,
			response_type: "code",
			state: "",
			prompt: "none",
			scope: ["identify", "guilds"],
		});

		const tokenRes = await fetch("/api/activity/token", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ code, guildId }),
		});
		if (!tokenRes.ok) {
			return { mode: "demo", reason: "Xác thực Discord thất bại" };
		}
		const tokenData = await tokenRes.json<{
			access_token: string;
			session_token: string;
			user: Extract<ActivityAuth, { mode: "live" }>["user"];
		}>();
		await sdk.commands.authenticate({ access_token: tokenData.access_token });

		return {
			mode: "live",
			guildId,
			sessionToken: tokenData.session_token,
			user: tokenData.user,
		};
	} catch {
		return { mode: "demo", reason: "Đang dùng chế độ xem trước" };
	}
}
