import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const Root = path.resolve(import.meta.dirname, "..");
const Out = path.join(import.meta.dirname, "out/image");
const Storage = path.join(import.meta.dirname, "out/storage");
const Server = process.env.IMAGE_SERVER_URL ?? "postgres://neighborly:neighborly@localhost:5432";
const Url = `${Server}/neighborly_image`;
const Block = 65536;
const sharp = createRequire(path.join(Root, "package.json"))("sharp");

rmSync(Out, { recursive: true, force: true });
rmSync(Storage, { recursive: true, force: true });
mkdirSync(Out, { recursive: true });
execFileSync("psql", [`${Server}/postgres`, "-qc", "drop database if exists neighborly_image", "-c", "create database neighborly_image template template0 encoding 'UTF8' locale 'C.UTF-8'"], { stdio: "inherit" });
const Environment = { ...process.env, DATABASE_URL: Url, STORAGE_DIR: Storage, DEMO_MODE: "true", SMTP_URL: "", TZ: "Europe/Bratislava" };
const BuiltAt = Date.now();
for (const Script of ["db:migrate", "db:seed"]) execFileSync("npm", ["run", "-s", Script], { cwd: Root, env: Environment, stdio: "inherit" });
execFileSync("psql", [Url, "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(import.meta.dirname, "image.sql")], { stdio: "inherit" });
const Dump = spawnSync("pg_dump", ["--no-owner", "--no-privileges", "--inserts", "--rows-per-insert=200", Url], { encoding: "utf8", maxBuffer: 1 << 28 });
if (Dump.status !== 0) throw new Error(Dump.stderr);
const Script = Dump.stdout.split("\n").filter((Line) => !/^(\\(un)?restrict|SET transaction_timeout|SET default_table_access_method)/.test(Line)).join("\n");

const Pages = await PGlite.create({ extensions: { pg_trgm, unaccent }, initDbStartParams: ["--wal-segsize=1", "--no-data-checksums"], startParams: [...PGlite.defaultStartParams, "-c", "full_page_writes=off", "-c", "wal_level=minimal", "-c", "max_wal_senders=0", "-c", "wal_init_zero=off", "-c", "min_wal_size=2MB", "-c", "max_wal_size=4MB"] });
await Pages.exec(Script);
await Pages.exec("reset all");
await Pages.exec("vacuum (full, freeze, analyze)");
await Pages.exec("update pg_database set datistemplate = false where datname like 'template%'");
for (const Name of ["template0", "template1"]) await Pages.exec(`alter database ${Name} allow_connections true`).then(() => Pages.exec(`drop database ${Name}`));
await Pages.exec("vacuum (freeze, analyze)");
await Pages.exec("checkpoint");
await Pages.exec("select pg_switch_wal()");
await Pages.exec("checkpoint");
const Segment = (await Pages.query("select pg_walfile_name(pg_current_wal_insert_lsn()) as name")).rows[0].name;
const Files = Pages.Module.FS;
await Pages.close();

const List = [];
const Chunks = [];
const Bodies = [];
let Offset = 0;
let Raw = 0;
function Walk(Folder, Name) {
	const State = Files.lstat(Folder);
	if (Name) List.push([Name, State.mode, 0, -1]);
	for (const Child of Files.readdir(Folder).sort()) {
		if (Child === "." || Child === "..") continue;
		const Target = `${Folder}/${Child}`;
		const Inner = Files.lstat(Target);
		if (Files.isDir(Inner.mode)) {
			Walk(Target, `${Name}/${Child}`);
			continue;
		}
		if (/^\/postmaster\.(pid|opts)$/.test(`${Name}/${Child}`)) continue;
		if (/^\/pg_wal\/[0-9A-F]{24}$/.test(`${Name}/${Child}`) && Child !== Segment) continue;
		const Body = Files.readFile(Target);
		List.push([`${Name}/${Child}`, Inner.mode, Body.length, Chunks.length]);
		Raw += Body.length;
		for (let At = 0; At < Body.length; At += Block) {
			const Part = Body.subarray(At, At + Block);
			if (Part.every((Byte) => Byte === 0)) {
				Chunks.push(0);
				continue;
			}
			const Packed = deflateRawSync(Part, { level: 9 });
			Bodies.push(Packed);
			Chunks.push(Packed.length);
			Offset += Packed.length;
		}
	}
}
Walk("/pglite/data", "");
const Data = Buffer.concat(Bodies);
const Version = createHash("sha256").update(Data).digest("hex").slice(0, 12);
writeFileSync(path.join(Out, "data.bin"), Data);
writeFileSync(path.join(Out, "manifest.json"), JSON.stringify({ Version, BuiltAt, Files: List, Chunks }));

const Pictures = [];
for (const Entry of readdirSync(Storage, { recursive: true, withFileTypes: true })) {
	if (!Entry.isFile()) continue;
	const Source = path.join(Entry.parentPath, Entry.name);
	const Key = path.relative(Storage, Source).split(path.sep).join("/");
	const Body = readFileSync(Source);
	Pictures.push([Key, Body]);
	if (!Key.endsWith(".webp")) continue;
	const { width: Width } = await sharp(Body).metadata();
	for (const Size of [160, 480, 960]) if (Width > Size) Pictures.push([Key.replace(/\.webp$/, `-${Size}.webp`), await sharp(Body).resize(Size).webp({ quality: 72 }).toBuffer()]);
}
let At = 0;
const Index = {};
for (const [Key, Body] of Pictures) {
	Index[Key] = [At, Body.length];
	At += Body.length;
}
writeFileSync(path.join(Out, "pictures.bin"), Buffer.concat(Pictures.map(([, Body]) => Body)));
writeFileSync(path.join(Out, "pictures.json"), JSON.stringify(Index));
execFileSync("psql", [`${Server}/postgres`, "-qc", "drop database if exists neighborly_image"], { stdio: "inherit" });
rmSync(Storage, { recursive: true, force: true });
console.log(`Image ${Version}: ${List.length} files, ${(Raw / 1048576).toFixed(1)} MB, packed ${(Data.length / 1048576).toFixed(2)} MB. Pictures: ${Pictures.length}, ${(At / 1048576).toFixed(2)} MB.`);
process.exit(0);
