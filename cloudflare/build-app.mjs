import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { build, transform } from "esbuild";

const Here = import.meta.dirname;
const Root = path.resolve(Here, "..");
const Source = path.join(Here, "out/source");
const Out = path.join(Here, "out/app");
const PublicUrl = process.env.PUBLIC_URL ?? "https://neighborly-app.pages.dev";
const IsFast = process.argv.includes("--bundle-only");

if (!IsFast) {
	rmSync(Source, { recursive: true, force: true });
	mkdirSync(Source, { recursive: true });
	for (const Name of ["src", "public", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "package.json"]) cpSync(path.join(Root, Name), path.join(Source, Name), { recursive: true });
	execFileSync("cp", ["-al", path.join(Root, "node_modules"), path.join(Source, "node_modules")]);
	execFileSync("cp", ["-al", path.join(Here, "node_modules/@opennextjs"), path.join(Source, "node_modules/@opennextjs")]);
	cpSync(path.join(Here, "overlay"), Source, { recursive: true });
	for (const Name of ["src/app/opengraph-image.tsx", "src/app/dev", "src/app/sitemap.ts", "src/instrumentation.ts"]) rmSync(path.join(Source, Name), { recursive: true, force: true });
	for (const Name of ["stripe", "web-push", "nodemailer", "sharp"]) {
		const Folder = path.join(Source, "node_modules", Name);
		rmSync(Folder, { recursive: true, force: true });
		mkdirSync(Folder, { recursive: true });
		writeFileSync(path.join(Folder, "package.json"), JSON.stringify({ name: Name, version: "0.0.0", type: "module", exports: "./index.js", types: "./index.d.ts" }));
		writeFileSync(path.join(Folder, "index.js"), `const Refuse = () => { throw new Error("${Name} is not part of the demo."); };\nexport default class Missing { constructor() { Refuse(); } static createTransport() { Refuse(); } }\nexport class WebPushError extends Error {}\nexport const sendNotification = Refuse;\n`);
	}
	for (const Entry of readdirSync(path.join(Source, "src"), { recursive: true, withFileTypes: true })) {
		const File = path.join(Entry.parentPath, Entry.name);
		if (!Entry.isFile() || !File.endsWith(".tsx") || File.endsWith("/src/lib/link.tsx")) continue;
		const Body = readFileSync(File, "utf8");
		if (Body.includes('from "next/link"')) writeFileSync(File, Body.replace('from "next/link"', 'from "@/lib/link"'));
	}
	const Words = path.join(Source, "words.mjs");
	await build({ entryPoints: [path.join(Root, "src/i18n/sk/index.ts")], outfile: Words, bundle: true, format: "esm", logLevel: "error" });
	const { Slovak } = await import(Words);
	rmSync(Words);
	writeFileSync(path.join(Source, "src/i18n/sk/words.json"), JSON.stringify(Slovak));
	writeFileSync(path.join(Source, "src/i18n/sk/index.ts"), 'import Words from "./words.json";\n\nexport const Slovak: Record<string, string> = Words;\n');
	const Picture = path.join(Source, "social.mjs");
	await build({ entryPoints: [path.join(Root, "src/app/opengraph-image.tsx")], outfile: Picture, bundle: true, format: "esm", platform: "node", jsx: "automatic", external: ["next/og.js"], plugins: [{ name: "language", setup: (Build) => {
		Build.onResolve({ filter: /^@\/server\/i18n$/ }, () => ({ path: "language", namespace: "language" }));
		Build.onResolve({ filter: /^next\/og$/ }, () => ({ path: "next/og.js", external: true }));
		Build.onLoad({ filter: /.*/, namespace: "language" }, () => ({ contents: "export const GetT = async () => (Text) => Text;" }));
	} }] });
	execFileSync("node", ["--input-type=module", "-e", `import { writeFileSync } from "node:fs"; const { default: Draw } = await import(${JSON.stringify(Picture)}); writeFileSync("src/app/opengraph-image.png", Buffer.from(await (await Draw()).arrayBuffer()));`], { cwd: Source, stdio: "inherit" });
	writeFileSync(path.join(Source, "src/app/opengraph-image.alt.txt"), "Neighborly");
	rmSync(Picture);
	const NextConfig = path.join(Source, "next.config.ts");
	writeFileSync(NextConfig, readFileSync(NextConfig, "utf8").replace(/serverExternalPackages: \[.*?\],/, "typescript: { ignoreBuildErrors: true },"));
	writeFileSync(path.join(Source, "src/server/pictures.json"), JSON.stringify(Object.keys(JSON.parse(readFileSync(path.join(Here, "out/image/pictures.json"), "utf8")))));
	writeFileSync(path.join(Source, "open-next.config.ts"), 'import { defineCloudflareConfig } from "@opennextjs/cloudflare";\nexport default defineCloudflareConfig({});\n');
	writeFileSync(path.join(Source, "wrangler.jsonc"), JSON.stringify({ name: "neighborly-app", main: ".open-next/worker.js", compatibility_date: "2026-12-01", compatibility_flags: ["nodejs_compat"], assets: { directory: ".open-next/assets", binding: "ASSETS" } }));
	const Values = { DATABASE_URL: "postgres://demo", APP_URL: PublicUrl, AUTH_SECRET: "only-used-while-building-0123456789", DEMO_MODE: "true", PUBLIC_DEMO: "true", INLINE_JOBS: "false", NEXT_PUBLIC_LIGHT_UPLOADS: "true", NEXT_TELEMETRY_DISABLED: "1" };
	execFileSync("node", [path.join(Here, "node_modules/@opennextjs/cloudflare/dist/cli/index.js"), "build"], { cwd: Source, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...Values }, stdio: ["ignore", process.env.VERBOSE ? "inherit" : "ignore", "inherit"], maxBuffer: 1 << 28 });
}
if (!existsSync(path.join(Source, ".open-next/worker.js"))) throw new Error("Build the app first.");

rmSync(Out, { recursive: true, force: true });
const Config = path.join(Here, "out/app.wrangler.json");
writeFileSync(Config, JSON.stringify({ name: "neighborly-app", main: path.join(Source, ".open-next/worker.js"), compatibility_date: "2026-12-01", compatibility_flags: ["nodejs_compat"], minify: true, keep_names: false }));
execFileSync(path.join(Here, "node_modules/.bin/wrangler"), ["deploy", "--dry-run", "--outdir", Out, "--config", Config], { cwd: Here, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_API_TOKEN: "" }, stdio: ["ignore", process.env.VERBOSE ? "inherit" : "ignore", "pipe"], maxBuffer: 1 << 28 });
for (const Name of readdirSync(Out)) if (/\.map$|README/.test(Name)) rmSync(path.join(Out, Name));
const { code: Plain } = await transform(readFileSync(path.join(Out, "worker.js"), "utf8"), { charset: "ascii", format: "esm", target: "es2024", minifyWhitespace: true, logLevel: "error" });
writeFileSync(path.join(Out, "server.js"), Plain.replace(/[^\x00-\x7f]/g, (Letter) => `\\u${Letter.charCodeAt(0).toString(16).padStart(4, "0")}`));
rmSync(path.join(Out, "worker.js"));
await build({ entryPoints: [path.join(Here, "app/worker.mjs")], outfile: path.join(Out, "worker.js"), bundle: true, format: "esm", target: "es2024", minify: true, external: ["node:*", "cloudflare:*", "./server.js"] });
console.log(readdirSync(Out).map((Name) => `${Name} ${(statSync(path.join(Out, Name)).size / 1024).toFixed(0)} KB`).join(", "));
