import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { BuildSiteWorker } from "../scripts/site-worker.mjs";

const Out = path.join(import.meta.dirname, "out");
const IsDry = process.argv.includes("--dry-run");
const Only = process.argv.find((Item) => Item.startsWith("--only="))?.slice(7).split(",");
const Account = process.env.CLOUDFLARE_ACCOUNT_ID;
const Project = process.env.SITE_PROJECT ?? "neighborly-app";
const PublicUrl = process.env.PUBLIC_URL ?? "https://neighborly-app.pages.dev";
if (!Account && !IsDry) throw new Error("Set CLOUDFLARE_ACCOUNT_ID.");

const Kinds = { js: "application/javascript+module", wasm: "application/wasm", bin: "application/octet-stream", txt: "text/plain" };
const Secret = (Name) => ({ type: "secret_text", name: Name, text: randomBytes(32).toString("base64url") });
const Text = (Name, Value) => ({ type: "plain_text", name: Name, text: Value });
const Object_ = (Name, Class, Script) => ({ type: "durable_object_namespace", name: Name, class_name: Class, ...(Script ? { script_name: Script } : {}) });
const Workers = [
	{ Name: "neighborly-pictures", Folder: "pictures", Main: "index.js", Classes: ["Converter"], Bindings: [Object_("PICTURES", "Converter")], Secrets: [] },
	{ Name: "neighborly-db", Folder: "db", Main: "index.js", Classes: ["DemoCopy", "CopyList"], Bindings: [Object_("COPIES", "DemoCopy"), Object_("LIST", "CopyList"), Text("MOST_COPIES", "300"), Text("COPIES_PER_DAY", "120"), Text("COPIES_PER_VISITOR", "8")], Secrets: [] },
	{
		Name: "neighborly-app", Folder: "app", Main: "worker.js", Classes: ["AppServer"],
		Bindings: [Object_("APP", "AppServer"), Object_("COPIES", "DemoCopy", "neighborly-db"), Object_("LIST", "CopyList", "neighborly-db"), Object_("PICTURES", "Converter", "neighborly-pictures"), Text("APP_URL", PublicUrl), Text("DATABASE_URL", "postgres://demo"), Text("DEMO_MODE", "true"), Text("PUBLIC_DEMO", "true"), Text("INLINE_JOBS", "false")],
		Secrets: ["AUTH_SECRET", "COPY_SECRET", "CRON_SECRET"],
	},
];

async function Call(Path, Options = {}) {
	const Answer = await fetch(`https://api.cloudflare.com/client/v4/accounts/${Account}${Path}`, { ...Options, headers: { ...Options.headers, authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}` } });
	const Result = await Answer.json();
	if (!Result.success) throw new Error(`${Options.method ?? "GET"} ${Path}: ${JSON.stringify(Result.errors)}`);
	return Result.result;
}

async function Pack(Form) {
	const Whole = new Response(Form);
	return { headers: { "content-type": Whole.headers.get("content-type") }, body: Buffer.from(await Whole.arrayBuffer()) };
}

function Weigh(Name, Bodies) {
	const Size = Bodies.reduce((Total, Body) => Total + Body.length, 0);
	const Packed = gzipSync(Buffer.concat(Bodies.map((Body) => Buffer.from(Body)))).length;
	console.log(`${Name}: ${Bodies.length} files, ${(Size / 1048576).toFixed(2)} MiB, compressed ${(Packed / 1048576).toFixed(2)} MiB`);
}

const Existing = IsDry ? [] : await Call("/workers/scripts");
for (const Worker of Workers) {
	if (Only && !Only.includes(Worker.Folder)) continue;
	const Folder = path.join(Out, Worker.Folder);
	if (!existsSync(path.join(Folder, Worker.Main))) throw new Error(`Build ${Worker.Folder} first.`);
	const Files = readdirSync(Folder).filter((Name) => Kinds[Name.split(".").at(-1)]).map((Name) => ({ Name, Body: readFileSync(path.join(Folder, Name)) }));
	Weigh(Worker.Name, Files.map((File) => File.Body));
	const Known = Existing.find((Item) => Item.id === Worker.Name);
	const Metadata = {
		main_module: Worker.Main,
		compatibility_date: "2026-12-01",
		compatibility_flags: ["nodejs_compat"],
		bindings: [...Worker.Bindings, ...(Known ? [] : Worker.Secrets.map(Secret))],
		keep_bindings: ["secret_text"],
		...(Known?.migration_tag === "one" ? {} : { migrations: { new_tag: "one", steps: [{ new_sqlite_classes: Worker.Classes }] } }),
	};
	const Form = new FormData();
	Form.set("metadata", JSON.stringify(Metadata));
	for (const File of Files) Form.set(File.Name, new Blob([File.Body], { type: Kinds[File.Name.split(".").at(-1)] }), File.Name);
	if (IsDry) {
		if (process.env.BUNDLES) writeFileSync(path.join(process.env.BUNDLES, `${Worker.Folder}.bundle`), (await Pack(Form)).body);
		console.log(JSON.stringify({ ...Metadata, bindings: Metadata.bindings.map((Item) => (Item.type === "secret_text" ? { ...Item, text: "(generated)" } : Item)) }));
		continue;
	}
	const Result = await Call(`/workers/scripts/${Worker.Name}`, { method: "PUT", ...(await Pack(Form)) });
	console.log(`${Worker.Name} is up, startup ${Result.startup_time_ms} ms`);
}

if (!Only || Only.includes("pages")) {
	const Site = path.join(Out, "site");
	if (!existsSync(path.join(Site, "index.html"))) throw new Error("Build the site first.");
	const { Code, Modules, Count } = BuildSiteWorker([Site, path.join(Out, "source/.open-next/assets")], path.join(Out, "image"));
	Weigh(`Pages ${Project}`, [Buffer.from(Code), ...Modules.map((Item) => Item.Body)]);
	const Setting = { deployment_configs: { production: { services: { NEIGHBORLY: { service: "neighborly-app", environment: "production" } } } } };
	const Bundle = new FormData();
	Bundle.set("metadata", JSON.stringify({ main_module: "index.js", compatibility_date: "2026-12-01" }));
	Bundle.set("index.js", new Blob([Code], { type: Kinds.js }), "index.js");
	for (const Item of Modules) Bundle.set(Item.Name, new Blob([Item.Body], { type: Kinds.bin }), `./${Item.Name}`);
	const Packed = await Pack(Bundle);
	if (IsDry) {
		if (process.env.BUNDLES) writeFileSync(path.join(process.env.BUNDLES, "pages.bundle"), Packed.body);
		console.log(JSON.stringify(Setting));
	} else {
		await Call(`/pages/projects/${Project}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(Setting) });
		const Form = new FormData();
		Form.set("manifest", "{}");
		Form.set("branch", "main");
		Form.set("_worker.bundle", new Blob([Packed.body], { type: Packed.headers["content-type"] }), "_worker.bundle");
		const Result = await Call(`/pages/projects/${Project}/deployments`, { method: "POST", ...(await Pack(Form)) });
		console.log(`Published ${Count} files: ${Result.url}, stage ${Result.latest_stage?.name} ${Result.latest_stage?.status}`);
	}
}
