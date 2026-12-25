import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, lstatSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { constants, createZstdCompress } from "node:zlib";

type Item = { Name: string; Path: string; Kind: "File" | "Folder" | "Link"; Size: number; Mode: number; Target: string };

function List(Root: string, Folder = ""): Item[] {
	return readdirSync(join(Root, Folder)).sort().flatMap((Base): Item[] => {
		const Name = Folder ? `${Folder}/${Base}` : Base;
		const Path = join(Root, Name);
		const Info = lstatSync(Path);
		if (Info.isSymbolicLink()) return [{ Name, Path, Kind: "Link", Size: 0, Mode: 0o755, Target: readlinkSync(Path) }];
		if (Info.isDirectory()) return [{ Name: `${Name}/`, Path, Kind: "Folder", Size: 0, Mode: 0o755, Target: "" }, ...List(Root, Name)];
		if (!Info.isFile()) throw new Error(`${Name} is not a file, a folder, or a link.`);
		return [{ Name, Path, Kind: "File", Size: Info.size, Mode: Info.mode & 0o111 ? 0o755 : 0o644, Target: "" }];
	});
}

function Header(Name: string, Type: string, Size: number, Mode: number, Target: string) {
	const Block = Buffer.alloc(512);
	const Octal = (Value: number, Length: number) => `${Value.toString(8).padStart(Length - 1, "0")}\0`;
	Block.write(Name, 0, 100);
	Block.write(Octal(Mode, 8), 100);
	Block.write(Octal(0, 8), 108);
	Block.write(Octal(0, 8), 116);
	Block.write(Octal(Size, 12), 124);
	Block.write(Octal(0, 12), 136);
	Block.write("        ", 148);
	Block.write(Type, 156);
	Block.write(Target, 157, 100);
	Block.write("ustar\u000000", 257);
	const Sum = Block.reduce((Total, Byte) => Total + Byte, 0);
	Block.write(`${Sum.toString(8).padStart(6, "0")}\0 `, 148);
	return Block;
}

const Pad = (Size: number) => Buffer.alloc((512 - (Size % 512)) % 512);

function Extended(Values: Record<string, string>) {
	const Text = Object.entries(Values).map(([Key, Value]) => {
		const Rest = Buffer.byteLength(` ${Key}=${Value}\n`);
		let Length = Rest + 1;
		while (Length !== Rest + String(Length).length) Length = Rest + String(Length).length;
		return `${Length} ${Key}=${Value}\n`;
	}).join("");
	const Body = Buffer.from(Text);
	return Buffer.concat([Header("extended", "x", Body.length, 0o644, ""), Body, Pad(Body.length)]);
}

async function* Tar(Items: Item[]) {
	for (const Item of Items) {
		const Long: Record<string, string> = {};
		if (Buffer.byteLength(Item.Name) > 100) Long["path"] = Item.Name;
		if (Buffer.byteLength(Item.Target) > 100) Long["linkpath"] = Item.Target;
		if (Object.keys(Long).length > 0) yield Extended(Long);
		yield Header(Item.Name, Item.Kind === "File" ? "0" : Item.Kind === "Folder" ? "5" : "2", Item.Size, Item.Mode, Item.Target);
		if (Item.Kind !== "File" || Item.Size === 0) continue;
		yield* createReadStream(Item.Path);
		if (Item.Size % 512 > 0) yield Pad(Item.Size);
	}
	yield Buffer.alloc(1024);
}

export async function HashFile(Path: string) {
	const Hash = createHash("sha256");
	for await (const Piece of createReadStream(Path)) Hash.update(Piece as Buffer);
	return Hash.digest("hex");
}

export async function Pack(Source: string, Output: string, Level = 19) {
	const Items = List(Source);
	await mkdir(dirname(Output), { recursive: true });
	const Compress = createZstdCompress({ params: { [constants.ZSTD_c_compressionLevel]: Level } });
	await pipeline(Readable.from(Tar(Items), { objectMode: false }), Compress, createWriteStream(Output));
	return { Size: statSync(Output).size, Sha256: await HashFile(Output), UnpackedSize: Items.reduce((Total, Item) => Total + Item.Size, 0), Files: Items.length };
}
