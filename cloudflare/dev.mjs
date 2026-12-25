import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Miniflare, convertV4MiniflareOptions } from "miniflare";

import { BuildSiteWorker } from "../scripts/site-worker.mjs";

const Here = import.meta.dirname;
const Out = path.join(Here, "out");
const Port = Number(process.env.PORT ?? 8799);
const State = process.env.STATE ?? path.join(Out, "state");
if (process.argv.includes("--fresh")) rmSync(State, { recursive: true, force: true });

const HasSite = !process.argv.includes("--no-site");
const Edge = path.join(Out, HasSite ? "edge" : "edge-bare");
rmSync(Edge, { recursive: true, force: true });
mkdirSync(Edge, { recursive: true });
const Site = BuildSiteWorker([...(HasSite ? [path.join(Out, "site")] : []), path.join(Out, "source/.open-next/assets")], path.join(Out, "image"));
writeFileSync(path.join(Edge, "index.js"), Site.Code);
for (const Item of Site.Modules) writeFileSync(path.join(Edge, Item.Name), Item.Body);

const Kind = (Name) => (Name.endsWith(".js") ? "ESModule" : Name.endsWith(".wasm") ? "CompiledWasm" : Name.endsWith(".bin") ? "Data" : "Text");
function Load(Name) {
	const Folder = path.join(Out, Name);
	if (!existsSync(Folder)) throw new Error(`Build ${Name} first.`);
	const Main = Name === "app" ? "worker.js" : "index.js";
	const Files = readdirSync(Folder).filter((File) => !/\.map$|\.md$/.test(File)).sort((First, Second) => Number(Second === Main) - Number(First === Main));
	return { modulesRoot: Folder, modules: Files.map((File) => ({ type: Kind(File), path: path.join(Folder, File) })), compatibilityDate: "2026-12-01", compatibilityFlags: ["nodejs_compat"] };
}
const Url = `http://localhost:${Port}`;
const Copies = { className: "DemoCopy", scriptName: "neighborly-db", useSQLite: true };
const List = { className: "CopyList", scriptName: "neighborly-db", useSQLite: true };
const Runtime = new Miniflare({ ...convertV4MiniflareOptions({
	port: Port,
	inspectorPort: process.env.INSPECT ? Number(process.env.INSPECT) : undefined,
	workers: [
		{ name: "edge", ...Load(path.basename(Edge)), serviceBindings: { NEIGHBORLY: "neighborly-app" } },
		...(process.env.PROBE ? [{ name: "probe", modulesRoot: "/", modules: [{ type: "ESModule", path: "/probe.js", contents: "export default { async fetch(Request, Env) { const Address = new URL(Request.url); const Id = Address.searchParams.get('id'); const Stub = Env.COPIES.get(Env.COPIES.idFromName(Id)); try { return Response.json((await Stub[Address.pathname.slice(1)]()) ?? null); } catch (Caught) { return new Response(String(Caught)); } } }" }], compatibilityDate: "2026-12-01", unsafeDirectSockets: [{ port: Number(process.env.PROBE) }], durableObjects: { COPIES: Copies } }] : []),
		{
			name: "neighborly-app", ...Load("app"),
			bindings: { APP_URL: Url, DATABASE_URL: "postgres://demo", AUTH_SECRET: "local-only-secret-0123456789-0123456789", COPY_SECRET: "local-only-copies-0123456789", CRON_SECRET: "local-only-jobs", DEMO_MODE: "true", PUBLIC_DEMO: "true", INLINE_JOBS: "false" },
			durableObjects: { APP: { className: "AppServer", useSQLite: true }, COPIES: Copies, LIST: List, PICTURES: { className: "Converter", scriptName: "neighborly-pictures", useSQLite: true } },
		},
		{ name: "neighborly-db", ...Load("db"), bindings: { COPIES_PER_VISITOR: "1000", COPIES_PER_DAY: process.env.COPIES_PER_DAY ?? "1000", COPY_HOURS: process.env.COPY_HOURS ?? "24" }, durableObjects: { COPIES: { className: "DemoCopy", useSQLite: true }, LIST: { className: "CopyList", useSQLite: true } } },
		{ name: "neighborly-pictures", ...Load("pictures"), durableObjects: { PICTURES: { className: "Converter", useSQLite: true } } },
	],
}), resourcePersistencePath: State });
await Runtime.ready;
console.log(`Ready on ${Url}`);
process.on("SIGINT", () => void Runtime.dispose().then(() => process.exit(0)));
process.on("SIGTERM", () => void Runtime.dispose().then(() => process.exit(0)));
