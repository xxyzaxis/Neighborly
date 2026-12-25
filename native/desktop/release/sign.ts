import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";

export type Artifact = { Url: string; Size: number; Sha256: string; UnpackedSize: number; Files: number; Entry: string };
export type Release = { Version: string; Rollout: number; Artifacts: Record<string, Artifact> };
export type Manifest = {
	Format: 1;
	Product: "neighborly";
	Channel: string;
	IssuedAt: number;
	ExpiresAt: number;
	Minimum: string | null;
	Releases: Release[];
	Launcher: { Version: string; Minimum: string | null; Artifacts: Record<string, Artifact> } | null;
};

const PrivateLead = Buffer.from("302e020100300506032b657004220420", "hex");
const PublicLead = Buffer.from("302a300506032b6570032100", "hex");

export function CreateKeys() {
	const Pair = generateKeyPairSync("ed25519");
	return {
		Private: Pair.privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("base64"),
		Public: Pair.publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64"),
	};
}

function ReadPrivate(Text: string) {
	const Seed = Buffer.from(Text.trim(), "base64");
	if (Seed.length !== 32) throw new Error("The signing key must be 32 bytes in base64. Create one with: npm run release -- keygen");
	return createPrivateKey({ key: Buffer.concat([PrivateLead, Seed]), format: "der", type: "pkcs8" });
}

export function PublicFrom(Private: string) {
	return createPublicKey(ReadPrivate(Private)).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
}

export function Seal(Content: Manifest, Private: string) {
	const Body = Buffer.from(JSON.stringify(Content, null, "\t"));
	const Header = Buffer.from(`neighborly-signed-1 ${sign(null, Body, ReadPrivate(Private)).toString("base64")}\n`);
	return Buffer.concat([Header, Body]);
}

export function Unseal(Envelope: Buffer, PublicKeys: string[]) {
	const End = Envelope.indexOf(10);
	const Header = Envelope.subarray(0, End).toString();
	const Body = Envelope.subarray(End + 1);
	const Signature = Buffer.from(Header.replace(/^neighborly-signed-1 /, ""), "base64");
	const IsGenuine = PublicKeys.some((Key) => verify(null, Body, createPublicKey({ key: Buffer.concat([PublicLead, Buffer.from(Key.trim(), "base64")]), format: "der", type: "spki" }), Signature));
	if (End < 0 || !IsGenuine) throw new Error("The manifest signature is not valid.");
	return JSON.parse(Body.toString()) as Manifest;
}
