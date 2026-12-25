import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { AddPiece, Publish, ReadManifest, Resign, Verify } from "../publish.ts";
import { CreateKeys, PublicFrom, Unseal } from "../sign.ts";

const Keys = CreateKeys();
const Work = mkdtempSync(join(tmpdir(), "neighborly-release-"));
const Fresh = () => mkdtempSync(join(Work, "case-"));
after(() => rmSync(Work, { recursive: true, force: true }));

async function Add(Site: string, Version: string, Platform = "linux-x64") {
	const Source = Fresh();
	const Deep = join(Source, "a".repeat(60), "b".repeat(60));
	mkdirSync(Deep, { recursive: true });
	writeFileSync(join(Source, "neighborly"), Version);
	writeFileSync(join(Deep, "long.txt"), "long");
	return AddPiece(Site, { Kind: "app", Version, Platform, Source, Entry: "neighborly", Level: 1 });
}

test("keys round trip", () => {
	assert.equal(PublicFrom(Keys.Private), Keys.Public);
});

test("publishes, keeps the wide release during a rollout, then drops it", async () => {
	const Site = Fresh();
	await Add(Site, "1.0.0");
	Publish({ Site, Key: Keys.Private });
	await Add(Site, "1.1.0");
	Publish({ Site, Key: Keys.Private, Rollout: 10 });
	const Staged = await Verify(Site, [Keys.Public]);
	assert.deepEqual(Staged.Releases.map((Release) => [Release.Version, Release.Rollout]), [["1.1.0", 10], ["1.0.0", 100]]);
	assert.deepEqual(Staged.Missing, []);
	Resign({ Site, Key: Keys.Private, Rollout: 100 });
	const Wide = ReadManifest(Site, [Keys.Public]);
	assert.deepEqual(Wide.Releases.map((Release) => Release.Version), ["1.1.0"]);
	assert.ok(Wide.IssuedAt > Staged.IssuedAt);
});

test("keeps an older release for a platform the new one lacks", async () => {
	const Site = Fresh();
	await Add(Site, "1.0.0");
	await Add(Site, "1.0.0", "windows-x64");
	Publish({ Site, Key: Keys.Private });
	await Add(Site, "1.1.0");
	assert.deepEqual(Publish({ Site, Key: Keys.Private }).Releases.map((Release) => Release.Version), ["1.1.0", "1.0.0"]);
});

test("refuses foreign keys, altered manifests, altered files, and bad input", async () => {
	const Site = Fresh();
	const Piece = await Add(Site, "1.0.0");
	Publish({ Site, Key: Keys.Private });
	const Envelope = readFileSync(join(Site, "channels/stable.signed"));
	assert.throws(() => Unseal(Envelope, [CreateKeys().Public]));
	assert.throws(() => Unseal(Buffer.concat([Envelope, Buffer.from(" ")]), [Keys.Public]));
	assert.throws(() => Publish({ Site, Key: CreateKeys().Private }));
	appendFileSync(join(Site, "channels", Piece.Artifact.Url), "x");
	await assert.rejects(Verify(Site, [Keys.Public]));
	await assert.rejects(Add(Site, "1.0"));
	assert.throws(() => Publish({ Site, Key: Keys.Private, Rollout: 101 }));
});
