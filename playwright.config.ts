import { defineConfig } from "@playwright/test";

import { Base } from "./tests/e2e/settings";

const IsRemote = Boolean(process.env.CI);

export default defineConfig({
	testDir: "tests/e2e",
	globalSetup: "./tests/e2e/setup.ts",
	fullyParallel: true,
	forbidOnly: IsRemote,
	retries: IsRemote ? 1 : 0,
	workers: 3,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: IsRemote ? [["list"], ["html", { open: "never" }]] : [["list"]],
	use: {
		baseURL: Base,
		locale: "en-US",
		timezoneId: "Europe/Bratislava",
		serviceWorkers: "block",
		trace: "off",
		screenshot: "only-on-failure",
		actionTimeout: 10_000,
		navigationTimeout: 20_000,
	},
	projects: [
		{ name: "desktop", use: { browserName: "chromium", viewport: { width: 1280, height: 800 } } },
		{ name: "phone", use: { browserName: "chromium", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
	],
});
