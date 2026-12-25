import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as Sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

import { AddPiece, Publish, ReadManifest } from "./publish.ts";
import { CreateKeys } from "./sign.ts";

const { values: Options } = parseArgs({ options: { launcher: { type: "string" }, stub: { type: "string" }, next: { type: "string" }, only: { type: "string" } } });
const IsWindows = process.platform === "win32";
const End = IsWindows ? ".exe" : "";
const Target = join(import.meta.dirname, "../launcher/target/debug");
const Launcher = Options.launcher ?? join(Target, `neighborly-launcher${End}`);
const Stub = Options.stub ?? join(Target, "examples", `stub_app${End}`);
const Platform = `${IsWindows ? "windows" : process.platform === "darwin" ? "macos" : "linux"}-${process.arch}`;
const Entry = `neighborly${End}`;
const Work = mkdtempSync(join(tmpdir(), "neighborly-harness-"));
const Keys = CreateKeys();
const Stranger = CreateKeys();
const Children = new Set<ChildProcess>();
const Payload = randomBytes(6_000_000);

type Fault = { CutAt: number | null; IsSlow: boolean; IsDown: boolean };

async function Serve(Site: string) {
	const Fault: Fault = { CutAt: null, IsSlow: false, IsDown: false };
	const Ranges: number[] = [];
	const Send = async (Body: Buffer, Response: ServerResponse) => {
		for (let At = 0; At < Body.length && !Response.destroyed; At += 65_536) {
			if (!Response.write(Body.subarray(At, At + 65_536))) await Promise.race([new Promise((Done) => Response.once("drain", Done)), Sleep(2000)]);
			if (Fault.IsSlow) await Sleep(60);
		}
		Response.end();
	};
	const Server = createServer((Request, Response) => {
		if (Fault.IsDown) return void Request.socket.destroy();
		const Path = join(Site, decodeURIComponent(new URL(Request.url ?? "/", "http://localhost").pathname));
		if (!Path.startsWith(Site) || !existsSync(Path) || !statSync(Path).isFile()) return void Response.writeHead(404).end();
		const Whole = readFileSync(Path);
		const From = Number(/^bytes=(\d+)-$/.exec(Request.headers.range ?? "")?.[1] ?? 0);
		if (From > 0) Ranges.push(From);
		const Body = Whole.subarray(From);
		Response.writeHead(From > 0 ? 206 : 200, { "Content-Length": Body.length, ...(From > 0 ? { "Content-Range": `bytes ${From}-${Whole.length - 1}/${Whole.length}` } : {}) });
		if (Fault.CutAt !== null && Path.endsWith(".zst")) {
			const Part = Body.subarray(0, Fault.CutAt);
			Fault.CutAt = null;
			return void Response.write(Part, () => setTimeout(() => Request.socket.destroy(), 50));
		}
		void Send(Body, Response);
	});
	await new Promise<void>((Done) => Server.listen(0, "127.0.0.1", Done));
	const Address = Server.address();
	if (Address === null || typeof Address === "string") throw new Error("No port.");
	return { Fault, Ranges, Url: `http://127.0.0.1:${Address.port}/channels/stable.signed`, Stop: () => Server.closeAllConnections() ?? Server.close() };
}

async function Prepare(Name: string) {
	const Folder = join(Work, Name);
	const Site = join(Folder, "site");
	const Root = join(Folder, "root");
	const StubLog = join(Folder, "starts.log");
	mkdirSync(Site, { recursive: true });
	const Server = await Serve(Site);
	const Release = async (Version: string, Kind: "good" | "crash" = "good", Key = Keys.Private) => {
		const Source = join(Folder, `source-${Version}`);
		mkdirSync(join(Source, "data"), { recursive: true });
		copyFileSync(Stub, join(Source, Entry));
		if (!IsWindows) chmodSync(join(Source, Entry), 0o755);
		writeFileSync(join(Source, "version.txt"), Version);
		writeFileSync(join(Source, "data/payload.bin"), Payload);
		if (Kind === "crash") writeFileSync(join(Source, "crash"), "");
		const Piece = await AddPiece(Site, { Kind: "app", Version, Platform, Source, Entry, Level: 1 });
		if (Key === Keys.Private) Publish({ Site, Key });
		return join(Site, "channels", Piece.Artifact.Url);
	};
	const Start = (Extra: Record<string, string> = {}, List: string[] = [], Program = Launcher) => {
		const Child = spawn(Program, List, {
			stdio: ["ignore", "inherit", "inherit"],
			env: {
				...process.env,
				HOME: Folder,
				...(process.platform === "linux" ? { DBUS_SESSION_BUS_ADDRESS: "disabled:", GTK_USE_PORTAL: "0" } : {}),
				XDG_DATA_HOME: join(Folder, "data"),
				XDG_CONFIG_HOME: join(Folder, "config"),
				NEIGHBORLY_ROOT: Root,
				NEIGHBORLY_UPDATE_URL: Server.Url,
				NEIGHBORLY_UPDATE_KEYS: Keys.Public,
				NEIGHBORLY_QUICK: "1",
				NEIGHBORLY_STUB_LOG: StubLog,
				NEIGHBORLY_STUB_SECONDS: "4",
				...Extra,
			},
		});
		Children.add(Child);
		const Ended = new Promise<void>((Done) => Child.once("exit", () => {
			Children.delete(Child);
			Done();
		}));
		return { Child, Ended };
	};
	const ReadText = (Path: string) => (existsSync(Path) ? readFileSync(Path, "utf8") : "");
	const Log = () => ReadText(join(Root, "launcher.log"));
	const Starts = () => ReadText(StubLog).trim().split("\n").filter(Boolean);
	const State = () => JSON.parse(ReadText(join(Root, "state.json"))) as { Current: string | null; Previous: string | null; IsConfirmed: boolean; Bad: string[] };
	const Until = async (What: string, Check: () => boolean, Limit = 40_000) => {
		const Deadline = Date.now() + Limit;
		while (!Check()) {
			if (Date.now() > Deadline) throw new Error(`Timed out waiting until ${What}.\n${Log()}`);
			await Sleep(100);
		}
	};
	const Stop = async (Run: ReturnType<typeof Start>) => {
		Run.Child.kill("SIGKILL");
		await Run.Ended;
	};
	const Install = async (Version: string) => {
		await Release(Version);
		await Start({ NEIGHBORLY_STUB_SECONDS: "2" }).Ended;
		Expect(State().Current === Version && State().IsConfirmed, `${Version} is installed and confirmed`);
	};
	return { Folder, Site, Root, Server, Release, Start, Log, Starts, State, Until, Stop, Install };
}

type Bench = Awaited<ReturnType<typeof Prepare>>;

function Expect(IsTrue: boolean, What: string) {
	if (!IsTrue) throw new Error(`Expected: ${What}.`);
}

const Scenarios: Record<string, (Bench: Bench) => Promise<void>> = {
	"installs and starts version 1, then updates to version 2 in the background": async (Bench) => {
		await Bench.Install("1.0.0");
		await Bench.Release("2.0.0");
		await Bench.Start().Ended;
		Expect(Bench.Starts().some((Line) => Line.startsWith("1.0.0") && Line.includes("--update-ready=2.0.0")), "the running app hears about version 2");
		Expect(Bench.State().Current === "2.0.0" && Bench.State().Previous === "1.0.0", "version 2 is installed and version 1 is kept");
		await Bench.Start().Ended;
		Expect(Bench.Starts().some((Line) => Line.startsWith("2.0.0") && Line.includes("--updated-from=1.0.0")), "version 2 starts and knows where it came from");
		Expect(Bench.State().IsConfirmed, "version 2 is confirmed");
	},
	"resumes a download after the connection breaks": async (Bench) => {
		await Bench.Release("1.0.0");
		Bench.Server.Fault.CutAt = 2_000_000;
		await Bench.Start().Ended;
		Expect(Bench.Server.Ranges.length === 1 && Bench.Server.Ranges[0]! > 1_000_000, "the second request asks for the rest");
		Expect(Bench.State().Current === "1.0.0", "version 1 is installed");
	},
	"resumes a download after the launcher is killed": async (Bench) => {
		const Archive = await Bench.Release("1.0.0");
		Bench.Server.Fault.IsSlow = true;
		const First = Bench.Start();
		const Part = join(Bench.Root, "downloads", `${ReadManifest(Bench.Site, [Keys.Public]).Releases[0]!.Artifacts[Platform]!.Sha256}.part`);
		await Bench.Until("a third is downloaded", () => existsSync(Part) && statSync(Part).size > statSync(Archive).size / 3);
		await Bench.Stop(First);
		Bench.Server.Fault.IsSlow = false;
		await Bench.Start().Ended;
		Expect(Bench.Server.Ranges.some((From) => From > 1_000_000), "the next start continues the file");
		Expect(Bench.State().Current === "1.0.0", "version 1 is installed");
	},
	"refuses a corrupted file on the first install and recovers": async (Bench) => {
		const Archive = await Bench.Release("1.0.0");
		const Good = readFileSync(Archive);
		const Bad = Buffer.from(Good);
		Bad[3_000_000]! ^= 1;
		writeFileSync(Archive, Bad);
		const Run = Bench.Start();
		await Bench.Until("the damage is reported", () => Bench.Log().includes("failed corrupt"));
		Expect(Bench.State().Current === null && Bench.Starts().length === 0, "nothing is installed or started");
		await Bench.Stop(Run);
		writeFileSync(Archive, Good);
		await Bench.Start().Ended;
		Expect(Bench.State().Current === "1.0.0", "the good file installs");
	},
	"keeps version 1 when the update is corrupted": async (Bench) => {
		await Bench.Install("1.0.0");
		const Archive = await Bench.Release("2.0.0");
		const Bad = readFileSync(Archive);
		Bad[3_000_000]! ^= 1;
		writeFileSync(Archive, Bad);
		await Bench.Start().Ended;
		Expect(Bench.Log().includes("does not match its signed hash"), "the damage is noticed");
		Expect(Bench.State().Current === "1.0.0", "version 1 stays");
	},
	"refuses a manifest signed with another key": async (Bench) => {
		await Bench.Install("1.0.0");
		await Bench.Release("2.0.0", "good", Stranger.Private);
		rmSync(join(Bench.Site, "channels"), { recursive: true });
		Publish({ Site: Bench.Site, Key: Stranger.Private });
		await Bench.Start().Ended;
		Expect(Bench.Log().includes("signature is not valid"), "the wrong key is noticed");
		Expect(Bench.State().Current === "1.0.0", "version 1 stays");
	},
	"refuses a replayed older manifest": async (Bench) => {
		await Bench.Install("1.0.0");
		const Old = readFileSync(join(Bench.Site, "channels/stable.signed"));
		await Bench.Release("2.0.0");
		await Bench.Start().Ended;
		writeFileSync(join(Bench.Site, "channels/stable.signed"), Old);
		await Bench.Start().Ended;
		Expect(Bench.Log().includes("older update information"), "the replay is noticed");
		Expect(Bench.State().Current === "2.0.0", "version 2 stays");
	},
	"goes back to version 1 when version 2 crashes": async (Bench) => {
		await Bench.Install("1.0.0");
		await Bench.Release("2.0.0", "crash");
		await Bench.Start().Ended;
		Expect(Bench.State().Current === "2.0.0", "version 2 waits for the next start");
		await Bench.Start().Ended;
		const State = Bench.State();
		Expect(State.Current === "1.0.0" && State.Bad.includes("2.0.0"), "version 1 is back and version 2 is marked bad");
		Expect(Bench.Log().includes("rolled back to 1.0.0") && Bench.Starts().at(-1)!.startsWith("1.0.0"), "version 1 runs");
		await Bench.Release("2.0.1");
		await Bench.Start().Ended;
		Expect(Bench.State().Current === "2.0.1", "a fixed version is accepted");
	},
	"does not blame a new version that is closed while it starts": async (Bench) => {
		await Bench.Install("1.0.0");
		await Bench.Release("2.0.0");
		await Bench.Start().Ended;
		await Bench.Start({ NEIGHBORLY_STUB_QUITS: "1" }).Ended;
		Expect(Bench.State().Current === "2.0.0" && Bench.State().Bad.length === 0, "version 2 stays");
		await Bench.Start().Ended;
		Expect(Bench.State().Current === "2.0.0" && Bench.State().IsConfirmed, "version 2 is confirmed on the next start");
	},
	"starts the installed version without a connection": async (Bench) => {
		await Bench.Install("1.0.0");
		Bench.Server.Fault.IsDown = true;
		await Bench.Start().Ended;
		Expect(Bench.Starts().filter((Line) => Line.startsWith("1.0.0")).length === 2, "version 1 starts again");
	},
	"explains a missing connection and a full disk": async (Bench) => {
		await Bench.Release("1.0.0");
		Bench.Server.Fault.IsDown = true;
		const Offline = Bench.Start();
		await Bench.Until("the missing connection is reported", () => Bench.Log().includes("failed offline"));
		await Bench.Stop(Offline);
		Bench.Server.Fault.IsDown = false;
		const Full = Bench.Start({ NEIGHBORLY_NO_SPACE: "1" });
		await Bench.Until("the full disk is reported", () => Bench.Log().includes("failed space"));
		await Bench.Stop(Full);
	},
	"passes links to the running app": async (Bench) => {
		await Bench.Install("1.0.0");
		const Run = Bench.Start({}, ["neighborly://events"]);
		await Bench.Until("the app runs", () => Bench.Starts().length >= 2);
		await Bench.Start({}, ["neighborly://messages"]).Ended;
		await Run.Ended;
		Expect(Bench.Starts().some((Line) => Line.includes("--health-marker") && Line.endsWith("neighborly://events")), "the first link starts the app");
		Expect(Bench.Starts().some((Line) => Line.trim() === "1.0.0 neighborly://messages"), "the second link reaches it");
	},
};

if (Options.next && process.platform !== "darwin") {
	const Next = Options.next;
	Scenarios["installs itself and updates itself"] = async (Bench) => {
		await Bench.Release("1.0.0");
		const Source = join(Bench.Folder, "launcher-source");
		mkdirSync(Source);
		copyFileSync(Next, join(Source, Entry));
		await AddPiece(Bench.Site, { Kind: "launcher", Version: "9.0.0", Platform, Source, Entry, Level: 1 });
		Publish({ Site: Bench.Site, Key: Keys.Private });
		await Bench.Start({ NEIGHBORLY_ADOPT: "1" }).Ended;
		const Home = join(Bench.Root, "launcher", IsWindows ? "Neighborly.exe" : "neighborly-launcher");
		await Bench.Until("the launcher is replaced", () => Bench.Log().includes("launcher 9.0.0"));
		await Bench.Until("the app closes", () => Bench.Log().trimEnd().endsWith("exit"));
		Expect(readFileSync(Home).equals(readFileSync(Next)), "the new launcher is in place");
	};
}

let Display: ChildProcess | null = null;
if (process.platform === "linux" && !process.env["DISPLAY"]) {
	const Number = `:${90 + (process.pid % 400)}`;
	Display = spawn("Xvfb", [Number, "-screen", "0", "1280x800x24"], { stdio: "ignore" });
	process.env["DISPLAY"] = Number;
	await Sleep(1000);
}
let Failures = 0;
try {
	for (const [Index, [Name, Run]] of Object.entries(Scenarios).entries()) {
		if (Options.only && !Name.includes(Options.only)) continue;
		const Bench = await Prepare(String(Index));
		const Began = Date.now();
		try {
			await Run(Bench);
			console.log(`ok    ${Name} (${((Date.now() - Began) / 1000).toFixed(1)} s)`);
		} catch (Problem) {
			Failures += 1;
			console.log(`FAIL  ${Name}\n${(Problem as Error).message}\n${Bench.Log()}`);
		}
		for (const Child of Children) Child.kill("SIGKILL");
		Bench.Server.Stop();
	}
} finally {
	Display?.kill();
	rmSync(Work, { recursive: true, force: true, maxRetries: 5 });
}
console.log(Failures === 0 ? "All scenarios passed." : `${Failures} failed.`);
process.exit(Failures === 0 ? 0 : 1);
