import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";

const Options = parseArgs({
	options: {
		app: { type: "string" },
		launcher: { type: "string" },
		version: { type: "string" },
		code: { type: "string" },
		out: { type: "string" },
		days: { type: "string", default: "90" },
		required: { type: "boolean", default: false },
		en: { type: "string" },
		sk: { type: "string" },
	},
}).values;

for (const Name of ["app", "launcher", "version", "code", "out"]) {
	if (!Options[Name]) throw new Error(`Missing --${Name}`);
}
const Seed = Buffer.from(process.env.NEIGHBORLY_SIGNING_KEY ?? "", "base64");
if (Seed.length !== 32) throw new Error("NEIGHBORLY_SIGNING_KEY must hold the 32-byte Ed25519 private key in base64");

const Now = Math.floor(Date.now() / 1000);
const Release = async (Path, Package, Required) => {
	const Bytes = await readFile(Path);
	return {
		Package: Package,
		VersionCode: Number(Options.code),
		Version: Options.version,
		MinimumSdk: 26,
		Size: Bytes.length,
		Sha256: createHash("sha256").update(Bytes).digest("hex"),
		Url: basename(Path),
		Required,
		...((Options.en || Options.sk) && { Notes: { ...(Options.en && { en: Options.en }), ...(Options.sk && { sk: Options.sk }) } }),
	};
};

const Bytes = Buffer.from(JSON.stringify({
	Format: 1,
	Product: "neighborly-android",
	Channel: "stable",
	IssuedAt: Now,
	ExpiresAt: Now + Number(Options.days) * 86_400,
	App: await Release(Options.app, "app.neighborly.android", Options.required),
	Launcher: await Release(Options.launcher, "app.neighborly.launcher", false),
}, null, "\t") + "\n");

const Key = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Seed]), format: "der", type: "pkcs8" });
const Header = Buffer.from(`neighborly-signed-1 ${sign(null, Bytes, Key).toString("base64")}\n`);
await writeFile(resolve(Options.out), Buffer.concat([Header, Bytes]));
console.log(`Public key: ${createPublicKey(Key).export({ format: "jwk" }).x.replaceAll("-", "+").replaceAll("_", "/")}=`);
