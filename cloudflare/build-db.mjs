import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

import { build } from "esbuild";

const Here = import.meta.dirname;
const Source = path.join(Here, "node_modules/@electric-sql/pglite/dist");
const Out = path.join(Here, "out/db");
rmSync(Out, { recursive: true, force: true });
mkdirSync(Out, { recursive: true });

function LowerMemory(Body, Pages) {
	const Leb = (Value) => {
		const Parts = [];
		do {
			const Low = Value & 127;
			Value >>>= 7;
			Parts.push(Value ? Low | 128 : Low);
		} while (Value);
		return Parts;
	};
	const Mark = Buffer.concat([Buffer.from([3]), Buffer.from("env"), Buffer.from([6]), Buffer.from("memory"), Buffer.from([2])]);
	const At = Body.indexOf(Mark) + Mark.length + 1;
	const Old = Leb(2048);
	const New = Leb(Pages);
	while (New.length < Old.length) {
		New[New.length - 1] |= 128;
		New.push(0);
	}
	if (At < Mark.length + 1 || Buffer.compare(Body.subarray(At, At + Old.length), Buffer.from(Old)) !== 0) throw new Error("PGlite changed: the memory import was not found.");
	Buffer.from(New).copy(Body, At);
	return Body;
}
writeFileSync(path.join(Out, "pglite.wasm"), LowerMemory(readFileSync(path.join(Source, "pglite.wasm")), 256));

function Untar(Body) {
	const Files = {};
	for (let At = 0; At + 512 <= Body.length && Body[At] !== 0; ) {
		const Name = Body.subarray(At, At + 100).toString().replace(/\0.*$/s, "");
		const Size = parseInt(Body.subarray(At + 124, At + 136).toString().replace(/\0.*$/s, "").trim(), 8);
		if (Size > 0) Files[Name.replace(/^\.?\//, "")] = Buffer.from(Body.subarray(At + 512, At + 512 + Size));
		At += 512 + Math.ceil(Size / 512) * 512;
	}
	return Files;
}

const Code = readdirSync(Source).filter((Name) => /^chunk-.*\.js$/.test(Name)).find((Name) => readFileSync(path.join(Source, Name), "utf8").includes("pglite.data"));
const Listing = /\{files:(\[.*?\]),remote_package_size:(\d+)\}/s.exec(readFileSync(path.join(Source, Code), "utf8"));
const Known = [...Listing[1].matchAll(/filename:"([^"]+)",start:(\d+),end:(\d+)/g)].map((Match) => ({ Name: Match[1], Start: +Match[2], End: +Match[3] }));
const Data = readFileSync(path.join(Source, "pglite.data"));
if (Data.length !== +Listing[2]) throw new Error("PGlite changed: the support files do not match.");
const Wanted = /^\/(home\/|pglite\/(bin\/|locale-a|share\/postgresql\/(timezonesets\/(Default|Europe\.txt)|timezone\/(UTC|GMT|Etc\/UTC|Europe\/(Bratislava|Prague|Vienna|London)|CET|EET))))/;
const Support = Known.filter((Item) => Wanted.test(Item.Name)).map((Item) => [Item.Name, Data.subarray(Item.Start, Item.End)]);
const Sides = {};
for (const Name of ["pg_trgm", "unaccent"]) {
	for (const [File, Body] of Object.entries(Untar(gunzipSync(readFileSync(path.join(Source, `${Name}.tar.gz`)))))) {
		if (File.endsWith(".so")) Sides[path.basename(File)] = Body;
		else if (/\.(control|rules)$/.test(File)) Support.push([`/pglite/${File}`, Body]);
	}
}
for (const Item of Known) if (/\/(plpgsql|dict_snowball)\.so$/.test(Item.Name)) Sides[path.basename(Item.Name)] = Data.subarray(Item.Start, Item.End);
for (const Name of Object.keys(Sides)) Support.push([`/pglite/lib/postgresql/${Name}`, Buffer.from("-")]);
let Offset = 0;
const Files = Support.map(([Name, Body]) => {
	const Start = Offset;
	Offset += Body.length;
	return { filename: Name, start: Start, end: Offset };
});
writeFileSync(path.join(Out, "support.bin"), Buffer.concat(Support.map(([, Body]) => Body)));
for (const [Name, Body] of Object.entries(Sides)) writeFileSync(path.join(Out, `side_${Name.replace(".so", "")}.wasm`), Body);

const Types = { i: 127, p: 127, j: 126, f: 125, d: 124, e: 111 };
const Signatures = ["pi", "ppp", "ipi"];
for (const Signature of Signatures) {
	const Pack = (Letters) => [Letters.length, ...[...Letters].map((Letter) => Types[Letter])];
	const Shape = [1, 96, ...Pack(Signature.slice(1)), ...Pack(Signature[0] === "v" ? "" : Signature[0])];
	writeFileSync(path.join(Out, `call_${Signature}.wasm`), Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, 1, Shape.length, ...Shape, 2, 7, 1, 1, 101, 1, 102, 0, 0, 7, 5, 1, 1, 102, 0, 0]));
}
for (const Name of ["data.bin", "manifest.json"]) copyFileSync(path.join(Here, "out/image", Name), path.join(Out, Name === "data.bin" ? "image.bin" : "image.json"));

function Replace(Text, From, To) {
	const Parts = Text.split(From);
	if (Parts.length < 2) throw new Error(`PGlite changed: "${String(From).slice(0, 60)}" was not found.`);
	return Parts.join(To);
}

const Entry = path.join(Out, "modules.mjs");
writeFileSync(Entry, `import Postgres from "./pglite.wasm";
import Support from "./support.bin";
import ImageData from "./image.bin";
import ImageText from "./image.txt";
${Object.keys(Sides).map((Name, Position) => `import S${Position} from "./side_${Name.replace(".so", "")}.wasm";`).join("\n")}
${Signatures.map((Name) => `import C_${Name} from "./call_${Name}.wasm";`).join("\n")}
export { ImageData, ImageText, Postgres, Support };
export const Sides = { ${Object.keys(Sides).map((Name, Position) => `${JSON.stringify(Name)}: S${Position}`).join(", ")} };
export const Calls = { ${Signatures.map((Name) => `${Name}: C_${Name}`).join(", ")} };
`);
copyFileSync(path.join(Out, "image.json"), path.join(Out, "image.txt"));

const Result = await build({
	entryPoints: [path.join(Here, "db/worker.mjs")],
	outfile: path.join(Out, "index.js"),
	bundle: true,
	format: "esm",
	target: "es2024",
	platform: "neutral",
	mainFields: ["module", "main"],
	conditions: ["import", "workerd"],
	minify: true,
	keepNames: false,
	metafile: true,
	external: ["cloudflare:*", "node:*", "./*.wasm", "./*.bin", "./*.txt"],
	plugins: [{
		name: "pglite",
		setup(Build) {
			Build.onResolve({ filter: /^neighborly:modules$/ }, () => ({ path: Entry }));
			Build.onResolve({ filter: /^(fs|util|zlib|stream|module|path|url|crypto)(\/promises)?$/ }, (Item) => ({ path: `node:${Item.path}`, external: true }));
			Build.onLoad({ filter: /pglite\/dist\/chunk-.*\.js$/ }, (Item) => {
				let Text = readFileSync(Item.path, "utf8");
				if (path.basename(Item.path) === Code) {
					Text = Replace(Text, Listing[0], JSON.stringify({ files: Files, remote_package_size: Offset }));
					Text = Replace(Text, "loadWebAssemblyModule=(binary,flags,libName,localScope,handle)=>{", "loadWebAssemblyModule=(binary,flags,libName,localScope,handle)=>{binary=Module.Sides[libName.split('/').pop()]??binary;");
					Text = Replace(Text, "convertJsFunctionToWasm=(e,t)=>{", "convertJsFunctionToWasm=(e,t)=>{if(Module.Calls[t])return new WebAssembly.Instance(Module.Calls[t],{e:{f:e}}).exports.f;throw new Error('No prepared call '+t);");
					Text = Replace(Text, "maximum:32768}),s={", "maximum:_.maximumMemory/65536}),s={");
				}
				Text = Text.replaceAll(/globalThis\.process\?\.versions\?\.node/g, "false").replaceAll("import.meta.url", '"file:///"');
				return { contents: Text, loader: "js" };
			});
		},
	}],
});
for (const Name of ["modules.mjs", "image.json"]) rmSync(path.join(Out, Name));
const Sizes = readdirSync(Out).map((Name) => [Name, readFileSync(path.join(Out, Name)).length]);
console.log(Sizes.map(([Name, Size]) => `${Name} ${(Size / 1024).toFixed(0)} KB`).join(", "));
if (Result.warnings.length > 0) console.log(Result.warnings);
