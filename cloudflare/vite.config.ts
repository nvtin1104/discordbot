import workersLint from "@cloudflare/oxlint-config/vite-plus";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflare()],
	fmt: { useTabs: true },
	lint: {
		extends: [workersLint],
		env: workersLint.env,
		ignorePatterns: [...workersLint.ignorePatterns, "scripts/**", "public/**"],
		options: { typeAware: true, typeCheck: true },
		overrides: [
			{
				// `import * as entrypoint` lets defineConfig infer the Worker's types.
				// cf only reads the entrypoint's path and doesn't load the module.
				files: ["cloudflare.config.ts"],
				rules: { "import/no-namespace": "off" },
			},
			{
				// Giao diện Discord Activity chạy trong trình duyệt.
				files: ["client/**"],
				env: { browser: true },
				rules: {
					"typescript/no-unsafe-type-assertion": "off",
					"typescript/no-unsafe-argument": "off",
					"typescript/no-unsafe-assignment": "off",
					"typescript/no-unsafe-call": "off",
					"typescript/no-unsafe-member-access": "off",
					"typescript/no-unsafe-return": "off",
				},
			},
			{
				// Dữ liệu theo tài liệu của Discord, không kiểm tra lại từng trường.
				files: ["src/gateway.ts", "src/bot.ts", "src/xidach.ts", "src/activity.ts", "test/**"],
				rules: { "typescript/no-unsafe-type-assertion": "off" },
			},
			{
				// Luật bài và cách tính level là JavaScript dùng chung, không có kiểu đầy đủ.
				files: ["src/**"],
				rules: {
					"typescript/no-unsafe-argument": "off",
					"typescript/no-unsafe-assignment": "off",
					"typescript/no-unsafe-call": "off",
					"typescript/no-unsafe-member-access": "off",
					"typescript/no-unsafe-return": "off",
					"oxc/bad-bitwise-operator": "off",
				},
			},
			{
				// Workers Logs captures console output from the Worker.
				files: ["src/**"],
				rules: {
					"no-console": ["error", { allow: ["log", "warn", "error"] }],
				},
			},
		],
	},
});
