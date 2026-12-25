import { existsSync, globSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { HashFile, Pack } from "./archive.ts";
import { PublicFrom, Seal, Unseal, type Artifact, type Manifest, type Release } from "./sign.ts";

export type Piece = { Kind: "app" | "launcher"; Version: string; Platform: string; Artifact: Artifact };
type Plan = { Site: string; Key: string; Rollout?: number; Days?: number; Minimum?: string | null; LauncherMinimum?: string | null; Previous?: Buffer | null; Channel?: string };

export const Platforms = ["windows-x64", "windows-arm64", "macos-universal", "macos-arm64", "macos-x64", "linux-x64", "linux-arm64"];
const ManifestPath = (Site: string, Channel = "stable") => join(Site, "channels", `${Channel}.signed`);

export function CompareVersions(Left: string, Right: string) {
	const Read = (Text: string) => Text.split(".").map(Number);
	const [First, Second] = [Read(Left), Read(Right)];
	return First[0]! - Second[0]! || First[1]! - Second[1]! || First[2]! - Second[2]!;
}

function RequireVersion(Version: string) {
	if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(Version)) throw new Error(`"${Version}" is not a version such as 1.4.0.`);
}

function RequireRollout(Percent: number) {
	if (!Number.isInteger(Percent) || Percent < 0 || Percent > 100) throw new Error("The rollout is a whole number from 0 to 100.");
}

export async function AddPiece(Site: string, Given: { Kind: Piece["Kind"]; Version: string; Platform: string; Source: string; Entry: string; Level?: number }) {
	RequireVersion(Given.Version);
	if (!Platforms.includes(Given.Platform)) throw new Error(`"${Given.Platform}" is not one of ${Platforms.join(", ")}.`);
	if (!existsSync(join(Given.Source, Given.Entry))) throw new Error(`${Given.Entry} is not in ${Given.Source}.`);
	const Url = `files/${Given.Kind}/${Given.Version}/neighborly-${Given.Kind}-${Given.Version}-${Given.Platform}.tar.zst`;
	const Packed = await Pack(Given.Source, join(Site, Url), Given.Level);
	const Result: Piece = { Kind: Given.Kind, Version: Given.Version, Platform: Given.Platform, Artifact: { Url: `../${Url}`, ...Packed, Entry: Given.Entry } };
	writeFileSync(join(Site, `${Url}.json`), JSON.stringify(Result, null, "\t"));
	return Result;
}

function Write(Site: string, Content: Manifest, Key: string) {
	const Path = ManifestPath(Site, Content.Channel);
	mkdirSync(dirname(Path), { recursive: true });
	writeFileSync(`${Path}.tmp`, Seal(Content, Key));
	renameSync(`${Path}.tmp`, Path);
	return Content;
}

export function ReadManifest(Site: string, PublicKeys: string[], Channel?: string) {
	return Unseal(readFileSync(ManifestPath(Site, Channel)), PublicKeys);
}

function Times(Days: number, Last: Manifest | null) {
	const Now = Math.floor(Date.now() / 1000);
	return { IssuedAt: Math.max(Now, (Last?.IssuedAt ?? 0) + 1), ExpiresAt: Now + Days * 86_400 };
}

function Prune(Releases: Release[]) {
	const Covered = new Set<string>();
	return Releases.filter((Release) => {
		const IsNeeded = Object.keys(Release.Artifacts).some((Platform) => !Covered.has(Platform));
		if (Release.Rollout === 100) for (const Platform of Object.keys(Release.Artifacts)) Covered.add(Platform);
		return IsNeeded;
	});
}

export function Publish(Given: Plan) {
	const { Site, Key, Rollout = 100, Days = 90, Channel = "stable" } = Given;
	RequireRollout(Rollout);
	const Before = Given.Previous ?? (existsSync(ManifestPath(Site, Channel)) ? readFileSync(ManifestPath(Site, Channel)) : null);
	const Last = Before ? Unseal(Before, [PublicFrom(Key)]) : null;
	const Pieces = globSync("files/*/*/*.json", { cwd: Site }).map((Path) => JSON.parse(readFileSync(join(Site, Path), "utf8")) as Piece);
	const Collect = (Kind: Piece["Kind"]) => {
		const Own = Pieces.filter((Piece) => Piece.Kind === Kind);
		const Version = Own.map((Piece) => Piece.Version).sort(CompareVersions).at(-1);
		return Version ? { Version, Artifacts: Object.fromEntries(Own.filter((Piece) => Piece.Version === Version).map((Piece) => [Piece.Platform, Piece.Artifact])) } : null;
	};
	const App = Collect("app");
	const Launcher = Collect("launcher");
	const Newest = Last?.Releases[0]?.Version;
	if (App && Newest && CompareVersions(App.Version, Newest) < 0) throw new Error(`Version ${App.Version} is older than the published ${Newest}. Publish a higher version instead.`);
	const Others = (Last?.Releases ?? []).filter((Release) => Release.Version !== App?.Version);
	const Releases = Prune([...(App ? [{ Version: App.Version, Rollout, Artifacts: App.Artifacts }] : []), ...Others]);
	if (Releases.length === 0) throw new Error("There is nothing to publish. Add a package first.");
	const IsNewLauncher = Launcher && (!Last?.Launcher || CompareVersions(Launcher.Version, Last.Launcher.Version) >= 0);
	return Write(Site, {
		Format: 1,
		Product: "neighborly",
		Channel,
		...Times(Days, Last),
		Minimum: Given.Minimum ?? Last?.Minimum ?? null,
		Releases,
		Launcher: IsNewLauncher ? { ...Launcher, Minimum: Given.LauncherMinimum ?? Last?.Launcher?.Minimum ?? null } : (Last?.Launcher ?? null),
	}, Key);
}

export function Resign(Given: { Site: string; Key: string; Days?: number; Version?: string; Rollout?: number }) {
	const Last = ReadManifest(Given.Site, [PublicFrom(Given.Key)]);
	if (Given.Rollout !== undefined) {
		RequireRollout(Given.Rollout);
		const Found = Last.Releases.find((Release) => Release.Version === (Given.Version ?? Last.Releases[0]?.Version));
		if (!Found) throw new Error(`Version ${Given.Version} is not published.`);
		Found.Rollout = Given.Rollout;
		Last.Releases = Prune(Last.Releases);
	}
	return Write(Given.Site, { ...Last, ...Times(Given.Days ?? 90, Last) }, Given.Key);
}

export async function Verify(Site: string, PublicKeys: string[]) {
	const Content = ReadManifest(Site, PublicKeys);
	if (Content.ExpiresAt * 1000 < Date.now()) throw new Error("The manifest has expired. Run: npm run release -- resign");
	const All = [...Content.Releases.flatMap((Release) => Object.values(Release.Artifacts)), ...Object.values(Content.Launcher?.Artifacts ?? {})];
	const Missing: string[] = [];
	for (const Artifact of All) {
		const Path = join(Site, "channels", Artifact.Url);
		if (!existsSync(Path)) Missing.push(Artifact.Url.slice(3));
		else if (statSync(Path).size !== Artifact.Size || (await HashFile(Path)) !== Artifact.Sha256) throw new Error(`${Artifact.Url} does not match its hash.`);
	}
	return { ...Content, Missing };
}
