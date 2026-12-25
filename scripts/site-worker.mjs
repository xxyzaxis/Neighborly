import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const Types = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png", webp: "image/webp", woff2: "font/woff2", ico: "image/x-icon" };

function List(Folder) {
	return readdirSync(Folder, { recursive: true, withFileTypes: true }).filter((Entry) => Entry.isFile() && !["_headers", "BUILD_ID"].includes(Entry.name)).map((Entry) => path.relative(Folder, path.join(Entry.parentPath, Entry.name)).split(path.sep).join("/"));
}

export function BuildSiteWorker(Folders, Images) {
	const Found = new Map();
	for (const Folder of Folders.filter((Item) => existsSync(Item))) {
		for (const File of List(Folder)) {
			if (Found.has(File)) continue;
			const Type = Types[File.split(".").at(-1)];
			if (!Type) throw new Error(`No content type for ${File}`);
			Found.set(File, { Body: readFileSync(path.join(Folder, File)), Type });
		}
	}
	const Entries = [...Found].map(([File, Item], Position) => ({ File, Name: `file${Position}.bin`, ...Item, Tag: createHash("sha256").update(Item.Body).digest("hex").slice(0, 20) }));
	const HasPictures = Boolean(Images) && existsSync(path.join(Images, "pictures.bin"));
	const Modules = Entries.map(({ Name, Body }) => ({ Name, Body }));
	if (HasPictures) Modules.push({ Name: "pictures.bin", Body: readFileSync(path.join(Images, "pictures.bin")) });
	const Code = `${Entries.map((Entry, Position) => `import F${Position} from "./${Entry.Name}";`).join("\n")}
${HasPictures ? 'import Pictures from "./pictures.bin";' : ""}
const PictureList = ${HasPictures ? readFileSync(path.join(Images, "pictures.json"), "utf8") : "{}"};
const Files = { ${Entries.map((Entry, Position) => `${JSON.stringify(`/${Entry.File}`)}: [F${Position}, ${JSON.stringify(Entry.Type)}, ${JSON.stringify(Entry.Tag)}]`).join(", ")} };
async function Forward(Request, App) {
	const Answer = await App.fetch(Request);
	const Key = Answer.headers.get("x-picture");
	if (!Key) return Answer;
	const Headers = new globalThis.Headers(Answer.headers);
	Headers.delete("x-picture");
	Headers.delete("content-length");
	const [Start, Size] = PictureList[Key] ?? [0, 0];
	return Size === 0 ? new Response(null, { status: 404 }) : new Response(${HasPictures ? "new Uint8Array(Pictures, Start, Size)" : "null"}, { status: 200, headers: Headers });
}
export default {
	fetch(Request, Env) {
		const Address = new URL(Request.url);
		const Path = Address.pathname;
		const IsReading = Request.method === "GET" || Request.method === "HEAD";
		const Found = IsReading ? Files[Path.endsWith("/") ? Path + "index.html" : Path] ?? Files[Path + ".html"] : undefined;
		if (!Found && Path === "/sk") return Response.redirect(Address.origin + "/sk/", 308);
		if (!Found && (Request.headers.has("next-router-prefetch") || Request.headers.has("next-router-segment-prefetch"))) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
		if (!Found && Env?.NEIGHBORLY && !Path.startsWith("/_next/static/")) return Forward(Request, Env.NEIGHBORLY);
		if (!IsReading) return new Response(null, { status: 405 });
		const [Body, Type, Tag] = Found ?? Files["/404.html"];
		const Headers = {
			"content-type": Type,
			etag: '"' + Tag + '"',
			"cache-control": Path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : Type.startsWith("text/html") ? "public, max-age=0, must-revalidate" : "public, max-age=3600",
			"content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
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
	return { Code, Modules, Count: Entries.length };
}
