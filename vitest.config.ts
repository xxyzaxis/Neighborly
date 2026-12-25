import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@": path.resolve("src"),
			"server-only": path.resolve("tests/support/empty.ts"),
			"next/headers": path.resolve("tests/support/next-headers.ts"),
		},
	},
	test: {
		include: ["tests/**/*.test.ts"],
		globalSetup: "tests/support/global.ts",
		setupFiles: ["tests/support/setup.ts"],
		fileParallelism: false,
		testTimeout: 20_000,
	},
});
