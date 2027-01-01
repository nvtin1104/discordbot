/** Kết nối WebSocket tới Discord Gateway, chạy được trong Durable Object. */

type Session = { id: string; seq: number; resumeUrl: string };
type Payload = { op: number; d: unknown; s: number | null; t: string | null };

type Handlers = {
	onDispatch(type: string, data: unknown): void;
	onClose(code: number, reason: string): void;
};

const CONNECT_TIMEOUT_MS = 20_000;
const DEFAULT_URL = "https://gateway.discord.gg";
// Guilds, GuildVoiceStates, GuildMessages. Không cần intent đặc quyền.
const INTENTS = 1 | (1 << 7) | (1 << 9);
const GUILD_MEMBERS = 1 << 1;
const GUILD_PRESENCES = 1 << 8;
// Discord trả các mã này khi cấu hình sai: kết nối lại sẽ không giúp được gì.
export const FATAL_CODES = new Set([4004, 4010, 4011, 4012, 4013, 4014]);
// Phiên cũ không dùng tiếp được, phải đăng nhập lại từ đầu.
const DEAD_SESSION_CODES = new Set([1000, 1001, 4007, 4009]);

export class Gateway {
	private socket: WebSocket | null = null;
	private heartbeat: ReturnType<typeof setTimeout> | null = null;
	private acked = true;
	// Chỉ giữ trong bộ nhớ: sau khi khởi động lại phải đăng nhập mới để nhận lại trạng thái máy chủ.
	private session: Session | null = null;
	/** Chỉ bật khi Server Members Intent đã được cấp, nếu không Discord từ chối kết nối. */
	membersIntent = false;
	presenceIntent = false;

	constructor(
		private readonly token: string,
		private readonly handlers: Handlers,
	) {}

	get open(): boolean {
		return this.socket !== null;
	}

	get resumable(): boolean {
		return this.session !== null;
	}

	async connect(): Promise<void> {
		const base = (this.session?.resumeUrl ?? DEFAULT_URL).replace(/^wss:/, "https:");
		const abort = new AbortController();
		const timeout = setTimeout(() => {
			abort.abort();
		}, CONNECT_TIMEOUT_MS);
		const response = await fetch(`${base}/?v=10&encoding=json`, {
			headers: { Upgrade: "websocket" },
			signal: abort.signal,
		}).finally(() => {
			clearTimeout(timeout);
		});
		const socket = response.webSocket;
		if (!socket) {
			this.session = null;
			throw new Error(`Gateway từ chối kết nối: HTTP ${response.status}`);
		}
		this.socket = socket;
		this.acked = true;
		socket.addEventListener("message", (event) => {
			if (this.socket === socket && typeof event.data === "string") {
				this.receive(JSON.parse(event.data) as Payload);
			}
		});
		socket.addEventListener("close", (event) => {
			this.closed(socket, event.code, event.reason);
		});
		socket.addEventListener("error", () => {
			this.closed(socket, 1006, "error");
		});
		socket.accept();
		// Không nhận được HELLO thì coi như kết nối hỏng.
		this.heartbeat = setTimeout(() => {
			this.drop(4000, "no hello");
		}, CONNECT_TIMEOUT_MS);
	}

	/** Đóng nhưng giữ phiên để có thể nối tiếp. */
	drop(code: number, reason: string): void {
		const socket = this.socket;
		if (!socket) {
			return;
		}
		try {
			socket.close(4000, reason);
		} catch {
			// Socket đã hỏng sẵn.
		}
		this.closed(socket, code, reason);
	}

	private closed(socket: WebSocket, code: number, reason: string): void {
		if (this.socket !== socket) {
			return;
		}
		this.socket = null;
		if (this.heartbeat) {
			clearTimeout(this.heartbeat);
		}
		if (DEAD_SESSION_CODES.has(code) || FATAL_CODES.has(code)) {
			this.session = null;
		}
		this.handlers.onClose(code, reason);
	}

	private send(op: number, data: unknown): void {
		this.socket?.send(JSON.stringify({ op, d: data }));
	}

	private beat(interval: number, delay: number): void {
		if (this.heartbeat) {
			clearTimeout(this.heartbeat);
		}
		this.heartbeat = setTimeout(() => {
			if (!this.acked) {
				this.drop(4000, "heartbeat timeout");
				return;
			}
			this.acked = false;
			this.send(1, this.session?.seq ?? null);
			this.beat(interval, interval);
		}, delay);
	}

	private receive(payload: Payload): void {
		if (payload.s !== null && this.session) {
			this.session.seq = payload.s;
		}
		switch (payload.op) {
			case 0:
				this.dispatch(payload);
				break;
			case 1:
				this.send(1, this.session?.seq ?? null);
				break;
			case 7:
				this.drop(4000, "reconnect requested");
				break;
			case 9:
				if (payload.d !== true) {
					this.session = null;
				}
				this.drop(4000, "invalid session");
				break;
			case 10: {
				const { heartbeat_interval: interval } = payload.d as { heartbeat_interval: number };
				this.beat(interval, interval * Math.random());
				this.identify();
				break;
			}
			case 11:
				this.acked = true;
				break;
			default:
		}
	}

	private identify(): void {
		if (this.session) {
			this.send(6, { token: this.token, session_id: this.session.id, seq: this.session.seq });
			return;
		}
		this.send(2, {
			token: this.token,
			intents: INTENTS | (this.membersIntent ? GUILD_MEMBERS : 0) | (this.presenceIntent ? GUILD_PRESENCES : 0),
			properties: { os: "linux", browser: "chambo-bot", device: "chambo-bot" },
		});
	}

	private dispatch({ t, d, s }: Payload): void {
		if (t === "READY") {
			const ready = d as { session_id: string; resume_gateway_url: string };
			this.session = { id: ready.session_id, resumeUrl: ready.resume_gateway_url, seq: s ?? 0 };
		}
		if (t) {
			this.handlers.onDispatch(t, d);
		}
	}
}
