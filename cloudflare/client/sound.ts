export type SoundKind =
	| "click"
	| "tab"
	| "preview"
	| "locked"
	| "equip"
	| "coin"
	| "pill"
	| "upgrade";

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
	if (typeof window === "undefined") {
		return null;
	}
	const Ctor =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Ctor) {
		return null;
	}
	if (!ctx) {
		try {
			ctx = new Ctor();
		} catch {
			return null;
		}
	}
	if (ctx.state === "suspended") {
		void ctx.resume().catch(() => {});
	}
	return ctx;
}

function tone(
	ac: AudioContext,
	type: OscillatorType,
	fStart: number,
	fEnd: number,
	startOffset: number,
	duration: number,
	peak: number,
) {
	const t0 = ac.currentTime + startOffset;
	const osc = ac.createOscillator();
	const gain = ac.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(fStart, t0);
	osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + duration);
	gain.gain.setValueAtTime(peak, t0);
	gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
	osc.connect(gain);
	gain.connect(ac.destination);
	osc.start(t0);
	osc.stop(t0 + duration + 0.005);
}

/** Tổng hợp âm thanh UI & RPG pixel ấm áp bằng Web Audio API (không dùng file ngoài). */
export function playUiSound(enabled: boolean, kind: SoundKind = "click"): void {
	if (!enabled) {
		return;
	}
	const ac = audioContext();
	if (!ac) {
		return;
	}
	try {
		if (kind === "tab") {
			tone(ac, "triangle", 520, 680, 0, 0.055, 0.055);
		} else if (kind === "preview") {
			tone(ac, "sine", 620, 880, 0, 0.075, 0.05);
		} else if (kind === "locked") {
			tone(ac, "square", 190, 135, 0, 0.075, 0.038);
		} else if (kind === "equip") {
			tone(ac, "triangle", 340, 220, 0, 0.04, 0.06);
			tone(ac, "sine", 540, 760, 0.035, 0.07, 0.05);
		} else if (kind === "coin") {
			tone(ac, "sine", 880, 988, 0, 0.05, 0.05);
			tone(ac, "sine", 1174, 1318, 0.05, 0.09, 0.05);
		} else if (kind === "pill") {
			tone(ac, "sine", 440, 660, 0, 0.07, 0.045);
			tone(ac, "sine", 660, 990, 0.06, 0.1, 0.045);
		} else if (kind === "upgrade") {
			tone(ac, "triangle", 523, 659, 0, 0.06, 0.055);
			tone(ac, "triangle", 659, 784, 0.055, 0.06, 0.055);
			tone(ac, "triangle", 784, 1046, 0.11, 0.12, 0.06);
		} else {
			tone(ac, "triangle", 420, 260, 0, 0.04, 0.06);
		}
	} catch {
		// Bỏ qua nếu trình duyệt chặn phát âm thanh
	}
}
