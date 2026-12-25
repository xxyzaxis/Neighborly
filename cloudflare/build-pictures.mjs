import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { build } from "esbuild";

const Out = path.join(import.meta.dirname, "out/pictures");
rmSync(Out, { recursive: true, force: true });
mkdirSync(Out, { recursive: true });
await build({
	entryPoints: [path.join(import.meta.dirname, "pictures/worker.mjs")],
	outfile: path.join(Out, "index.js"),
	bundle: true,
	format: "esm",
	target: "es2024",
	platform: "neutral",
	mainFields: ["module", "main"],
	minify: true,
	external: ["cloudflare:*", "node:*"],
	define: { "import.meta.url": '"file:///"' },
	plugins: [{
		name: "wasm",
		setup(Build) {
			Build.onResolve({ filter: /\.wasm$/ }, (Item) => {
				const Name = path.basename(Item.path);
				copyFileSync(path.join(import.meta.dirname, "node_modules", Item.path), path.join(Out, Name));
				return { path: `./${Name}`, external: true };
			});
			Build.onResolve({ filter: /^@jsquash\/.*\.js$/ }, (Item) => ({ path: path.join(import.meta.dirname, "node_modules", Item.path) }));
			Build.onResolve({ filter: /^(fs|path|url|crypto|module)$/ }, (Item) => ({ path: `node:${Item.path}`, external: true }));
		},
	}],
});
console.log(readdirSync(Out).map((Name) => `${Name} ${(readFileSync(path.join(Out, Name)).length / 1024).toFixed(0)} KB`).join(", "));
