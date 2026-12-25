import { execFileSync } from "node:child_process";
import { cpSync, existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { flipFuses, FuseV1Options, FuseVersion } from "@electron/fuses";
import { packager, type HookFunctionArgs, type Options } from "@electron/packager";

const Root = join(import.meta.dirname, "..");
const Source = join(Root, "app");
const Output = join(Source, "dist");
const { positionals: Words, values: Given } = parseArgs({ allowPositionals: true, options: { platform: { type: "string" }, arch: { type: "string" }, version: { type: "string" }, out: { type: "string" } } });
const ReadVersion = (Path: string) => (JSON.parse(readFileSync(join(Root, Path), "utf8")) as { version: string }).version;
const Version = Given.version ?? process.env["NEIGHBORLY_VERSION"] ?? ReadVersion("package.json");

function Build() {
	const Origin = new URL(process.env["NEIGHBORLY_ORIGIN"] ?? "http://localhost:3000");
	const IsLocal = ["localhost", "127.0.0.1"].includes(Origin.hostname);
	if (Origin.protocol !== "https:" && !IsLocal) throw new Error("NEIGHBORLY_ORIGIN must start with https://.");
	if (Words[0] === "package" && IsLocal && !process.env["NEIGHBORLY_ALLOW_LOCAL"]) throw new Error("Set NEIGHBORLY_ORIGIN to the address of the web app.");
	rmSync(Output, { recursive: true, force: true });
	mkdirSync(Output, { recursive: true });
	execFileSync(process.execPath, [join(Root, "node_modules/typescript/bin/tsc"), "-p", Source], { stdio: "inherit" });
	for (const Name of ["assets", "offline"]) cpSync(join(Source, Name), join(Output, Name), { recursive: true });
	writeFileSync(join(Output, "config.json"), JSON.stringify({ Origin: Origin.origin }));
	writeFileSync(join(Output, "package.json"), JSON.stringify({ name: "neighborly", productName: "Neighborly", version: Version, type: "module", main: "main.js", description: "Your neighborhood in one place", author: "Neighborly" }));
}

async function Harden({ buildPath: Folder, platform: Platform }: HookFunctionArgs) {
	for (const Path of globSync("**/locales/*.pak", { cwd: Folder })) if (!/(en-US|sk)\.pak$/.test(Path)) rmSync(join(Folder, Path));
	for (const Path of globSync("**/Electron Framework.framework/Versions/A/Resources/*.lproj", { cwd: Folder })) if (!/(en|sk)\.lproj$/.test(Path)) rmSync(join(Folder, Path), { recursive: true });
	const Program = Platform === "darwin" ? "Electron.app" : Platform === "win32" ? "electron.exe" : "electron";
	await flipFuses(join(Folder, Program), {
		version: FuseVersion.V1,
		resetAdHocDarwinSignature: Platform === "darwin",
		[FuseV1Options.RunAsNode]: false,
		[FuseV1Options.EnableCookieEncryption]: true,
		[FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
		[FuseV1Options.EnableNodeCliInspectArguments]: false,
		[FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: Platform !== "linux",
		[FuseV1Options.OnlyLoadAppFromAsar]: true,
		[FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
	});
}

function ReadSigning(Platform: string): Partial<Options> {
	const Env = process.env;
	if (Platform !== "darwin") return {};
	if (!Env["APPLE_SIGNING_IDENTITY"]) return process.platform === "darwin" ? { osxSign: { identity: "-", identityValidation: false, continueOnError: false } } : {};
	const Notarize = Env["APPLE_API_KEY_PATH"] ? { osxNotarize: { appleApiKey: Env["APPLE_API_KEY_PATH"], appleApiKeyId: Env["APPLE_API_KEY"]!, appleApiIssuer: Env["APPLE_API_ISSUER"]! } } : {};
	return { osxSign: { identity: Env["APPLE_SIGNING_IDENTITY"], continueOnError: false }, ...Notarize };
}

async function Package() {
	const Platform = (Given.platform ?? process.platform) as "win32" | "darwin" | "linux";
	const Arch = (Given.arch ?? (Platform === "darwin" ? "universal" : process.arch)) as "x64" | "arm64" | "universal";
	const Icons = join(Root, "launcher/shell/icons");
	const [Folder] = await packager({
		dir: Output,
		out: Given.out ?? join(Root, "dist/app"),
		name: "Neighborly",
		executableName: Platform === "linux" ? "neighborly" : "Neighborly",
		platform: Platform,
		arch: Arch,
		appVersion: Version,
		appBundleId: "com.neighborly.desktop",
		appCategoryType: "public.app-category.social-networking",
		appCopyright: "Neighborly",
		electronVersion: ReadVersion("node_modules/electron/package.json"),
		asar: true,
		prune: false,
		overwrite: true,
		quiet: true,
		icon: join(Icons, Platform === "darwin" ? "icon.icns" : "icon.ico"),
		afterExtract: [Harden],
		extendInfo: { NSLocationUsageDescription: "Centers the map on your surroundings.", NSLocationWhenInUseUsageDescription: "Centers the map on your surroundings.", CFBundleLocalizations: ["en", "sk"] },
		win32metadata: { CompanyName: "Neighborly", FileDescription: "Neighborly", ProductName: "Neighborly" },
		...ReadSigning(Platform),
	});
	if (!Folder || !existsSync(Folder)) throw new Error("Packaging produced nothing.");
	console.log(Folder);
}

Build();
if (Words[0] === "package") await Package();
