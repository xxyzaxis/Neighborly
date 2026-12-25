import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { AddPiece, Publish, Resign, Verify, type Piece } from "./publish.ts";
import { CreateKeys, PublicFrom } from "./sign.ts";

const { positionals: Words, values: Options } = parseArgs({
	allowPositionals: true,
	options: {
		site: { type: "string", default: "dist/site" },
		out: { type: "string" },
		kind: { type: "string" },
		platform: { type: "string" },
		version: { type: "string" },
		source: { type: "string" },
		entry: { type: "string" },
		rollout: { type: "string" },
		days: { type: "string" },
		minimum: { type: "string" },
		"launcher-minimum": { type: "string" },
		previous: { type: "string" },
	},
});

const Usage = `npm run release -- <command>

keygen  --out <file>                       Create a signing key. Prints the public key.
pack    --kind app|launcher --platform linux-x64 --version 1.0.0 --source <folder> --entry <program>
publish [--rollout 10] [--days 90] [--minimum 1.0.0] [--launcher-minimum 1.0.0] [--previous <url or file>]
rollout --rollout 50 [--version 1.0.0]     Change how many people get a version. 0 stops it.
resign  [--days 90]                        Sign again before the manifest expires.
verify                                     Check the signature and every file.

All commands take --site <folder>. Signing reads NEIGHBORLY_SIGNING_KEY.`;

function Require(Name: keyof typeof Options) {
	const Value = Options[Name];
	if (!Value) throw new Error(`--${Name} is missing.\n\n${Usage}`);
	return Value;
}

function ReadKey() {
	const Key = process.env["NEIGHBORLY_SIGNING_KEY"];
	if (!Key) throw new Error("NEIGHBORLY_SIGNING_KEY is not set.");
	return Key;
}

const Amount = (Text: string | undefined) => (Text === undefined ? undefined : Number(Text));

async function ReadPrevious(Place: string | undefined) {
	if (!Place) return null;
	if (existsSync(Place)) return readFileSync(Place);
	if (!Place.startsWith("https://")) throw new Error("--previous is a file or an https address.");
	const Response = await fetch(Place, { cache: "no-store" });
	if (Response.status === 404) {
		console.log("No manifest is published yet. This is the first release.");
		return null;
	}
	if (!Response.ok) throw new Error(`${Place} answered ${Response.status}.`);
	return Buffer.from(await Response.arrayBuffer());
}

async function Run() {
	const Site = resolve(Options.site);
	switch (Words[0]) {
		case "keygen": {
			const Keys = CreateKeys();
			writeFileSync(Require("out"), Keys.Private, { mode: 0o600, flag: "wx" });
			console.log(`Private key: ${resolve(Require("out"))} (keep a copy offline, add it to CI as NEIGHBORLY_SIGNING_KEY)\nPublic key, NEIGHBORLY_UPDATE_KEYS: ${Keys.Public}`);
			return;
		}
		case "pack": {
			const Piece = await AddPiece(Site, { Kind: Require("kind") as Piece["Kind"], Platform: Require("platform"), Version: Require("version"), Source: resolve(Require("source")), Entry: Require("entry") });
			console.log(`${Piece.Artifact.Url.slice(3)}  ${(Piece.Artifact.Size / 1e6).toFixed(1)} MB, ${(Piece.Artifact.UnpackedSize / 1e6).toFixed(1)} MB installed`);
			return;
		}
		case "publish": {
			const Content = Publish({ Site, Key: ReadKey(), Rollout: Amount(Options.rollout), Days: Amount(Options.days), Minimum: Options.minimum ?? null, LauncherMinimum: Options["launcher-minimum"] ?? null, Previous: await ReadPrevious(Options.previous) });
			console.log(`Signed ${Content.Releases.map((Release) => `${Release.Version} (${Release.Rollout}%)`).join(", ")}. Expires ${new Date(Content.ExpiresAt * 1000).toISOString().slice(0, 10)}.`);
			return;
		}
		case "rollout":
			Resign({ Site, Key: ReadKey(), Days: Amount(Options.days), Version: Options.version, Rollout: Number(Require("rollout")) });
			return console.log("Signed.");
		case "resign":
			Resign({ Site, Key: ReadKey(), Days: Amount(Options.days) });
			return console.log("Signed.");
		case "verify": {
			const Keys = process.env["NEIGHBORLY_UPDATE_KEYS"]?.split(",") ?? [PublicFrom(ReadKey())];
			const Content = await Verify(Site, Keys);
			console.log(`Valid: ${Content.Releases.map((Release) => Release.Version).join(", ")}`);
			if (Content.Missing.length > 0) console.log(`Not in this folder, so not checked:\n${Content.Missing.join("\n")}`);
			return;
		}
		default:
			console.log(Usage);
			process.exitCode = 1;
	}
}

await Run().catch((Problem: Error) => {
	console.error(Problem.message);
	process.exitCode = 1;
});
