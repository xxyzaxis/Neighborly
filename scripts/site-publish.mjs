import path from "node:path";

import { BuildSiteWorker } from "./site-worker.mjs";

const Folder = path.resolve("dist/site");
const Project = process.env.SITE_PROJECT ?? "neighborly-app";
const Account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!Account) throw new Error("Set CLOUDFLARE_ACCOUNT_ID.");

const { Code, Modules, Count } = BuildSiteWorker([Folder, path.resolve("cloudflare/out/source/.open-next/assets")], path.resolve("cloudflare/out/image"));
const Bundle = new FormData();
Bundle.set("metadata", JSON.stringify({ main_module: "index.js", compatibility_date: "2026-12-01" }));
Bundle.set("index.js", new Blob([Code], { type: "application/javascript+module" }), "index.js");
for (const Entry of Modules) Bundle.set(Entry.Name, new Blob([Entry.Body], { type: "application/octet-stream" }), `./${Entry.Name}`);
const Packed = new Response(Bundle);
const Form = new FormData();
Form.set("manifest", "{}");
Form.set("branch", "main");
Form.set("_worker.bundle", new Blob([await Packed.arrayBuffer()], { type: Packed.headers.get("content-type") }), "_worker.bundle");
const Outgoing = new Response(Form);
const Answer = await fetch(`https://api.cloudflare.com/client/v4/accounts/${Account}/pages/projects/${Project}/deployments`, { method: "POST", headers: { "content-type": Outgoing.headers.get("content-type"), authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}` }, body: Buffer.from(await Outgoing.arrayBuffer()) });
const Result = await Answer.json();
if (!Result.success) throw new Error(JSON.stringify(Result.errors));
console.log(`Published ${Count} files: ${Result.result.url}, stage ${Result.result.latest_stage?.name} ${Result.result.latest_stage?.status}`);
