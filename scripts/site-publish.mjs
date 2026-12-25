import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const Folder = path.resolve("dist/site");
const Project = process.env.SITE_PROJECT ?? "neighborly-app";
const Account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!Account) throw new Error("Set CLOUDFLARE_ACCOUNT_ID.");

const Files = readdirSync(Folder, { recursive: true, withFileTypes: true }).filter((Entry) => Entry.isFile() && Entry.name !== "_headers").map((Entry) => path.relative(Folder, path.join(Entry.parentPath, Entry.name)).split(path.sep).join("/"));
const Types = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2" };
const Entries = Files.map((File, Position) => {
	const Body = readFileSync(path.join(Folder, File));
	const Type = Types[File.split(".").at(-1)];
	if (!Type) throw new Error(`No content type for ${File}`);
	return { File, Name: `file${Position}.bin`, Body, Type, Tag: createHash("sha256").update(Body).digest("hex").slice(0, 20) };
});
const Worker = `${Entries.map((Entry, Position) => `import F${Position} from "./${Entry.Name}";`).join("\n")}
const Files = { ${Entries.map((Entry, Position) => `${JSON.stringify(`/${Entry.File}`)}: [F${Position}, ${JSON.stringify(Entry.Type)}, ${JSON.stringify(Entry.Tag)}]`).join(", ")} };
export default {
	fetch(Request) {
		const Address = new URL(Request.url);
		if (Request.method !== "GET" && Request.method !== "HEAD") return new Response(null, { status: 405 });
		const Path = Address.pathname;
		if (Path === "/sk") return Response.redirect(Address.origin + "/sk/", 308);
		const Found = Files[Path.endsWith("/") ? Path + "index.html" : Path] ?? Files[Path + ".html"];
		const [Body, Type, Tag] = Found ?? Files["/404.html"];
		const Headers = {
			"content-type": Type,
			etag: '"' + Tag + '"',
			"cache-control": Path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : Type.startsWith("text/html") ? "public, max-age=0, must-revalidate" : "public, max-age=3600",
			"content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
			"x-content-type-options": "nosniff",
			"referrer-policy": "strict-origin-when-cross-origin",
			"permissions-policy": "camera=(), microphone=(), geolocation=()",
			"x-robots-tag": "noindex",
		};
		if (Found && Request.headers.get("if-none-match")?.includes(Tag)) return new Response(null, { status: 304, headers: Headers });
		return new Response(Request.method === "HEAD" ? null : Body, { status: Found ? 200 : 404, headers: Headers });
	},
};
`;
const Bundle = new FormData();
Bundle.set("metadata", JSON.stringify({ main_module: "index.js", compatibility_date: "2026-12-01" }));
Bundle.set("index.js", new Blob([Worker], { type: "application/javascript+module" }), "index.js");
for (const Entry of Entries) Bundle.set(Entry.Name, new Blob([Entry.Body], { type: "application/octet-stream" }), `./${Entry.Name}`);
const Packed = new Response(Bundle);
const Form = new FormData();
Form.set("manifest", "{}");
Form.set("branch", "main");
Form.set("_worker.bundle", new Blob([await Packed.arrayBuffer()], { type: Packed.headers.get("content-type") }), "_worker.bundle");
const Outgoing = new Response(Form);
const Answer = await fetch(`https://api.cloudflare.com/client/v4/accounts/${Account}/pages/projects/${Project}/deployments`, { method: "POST", headers: { "content-type": Outgoing.headers.get("content-type"), authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}` }, body: Buffer.from(await Outgoing.arrayBuffer()) });
const Result = await Answer.json();
if (!Result.success) throw new Error(JSON.stringify(Result.errors));
console.log(`Published ${Entries.length} files: ${Result.result.url}, stage ${Result.result.latest_stage?.name} ${Result.result.latest_stage?.status}`);
