import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "xianxiabot",
		compatibilityDate: "2026-12-17",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		observability: { enabled: true, logs: { enabled: true } },
		env: { DISCORD_TOKEN: bindings.secret(), AI: bindings.ai() },
		triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
		exports: { DiscordBot: exports.durableObject({ storage: "sqlite" }) },
	},
});
