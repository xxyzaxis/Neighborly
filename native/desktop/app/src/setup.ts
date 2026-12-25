import { readFileSync } from "node:fs";
import { join } from "node:path";

const Folder = import.meta.dirname;
const Config = JSON.parse(readFileSync(join(Folder, "config.json"), "utf8")) as { Origin: string };

export const Origin = new URL(Config.Origin).origin;
export const Asset = (Name: string) => join(Folder, "assets", Name);
export const PreloadPath = join(Folder, "preload.cjs");
export const OfflineFolder = join(Folder, "offline");
export const OfflineAddress = "neighborly-offline://page/index.html";

export function ReadArguments(List: string[]) {
	const Value = (Name: string) => List.find((Item) => Item.startsWith(`--${Name}=`))?.slice(Name.length + 3) ?? null;
	const Has = (Name: string) => List.includes(`--${Name}`);
	return {
		Marker: Value("health-marker"),
		Token: Value("health-token"),
		UpdatedFrom: Value("updated-from"),
		Launcher: Value("launcher"),
		LauncherProcess: Number(Value("launcher-pid")) || null,
		UpdateReady: Value("update-ready"),
		IsHidden: Has("hidden"),
		IsQuitting: Has("quit"),
		IsRestarting: Has("quit-for-update"),
		Link: List.find((Item) => Item.startsWith("neighborly:")) ?? null,
	};
}

export type Arguments = ReturnType<typeof ReadArguments>;

export function IsInside(Address: string) {
	try {
		return new URL(Address).origin === Origin;
	} catch {
		return false;
	}
}

export function ReadLink(Link: string) {
	const Path = Link.replace(/^neighborly:\/*/i, "").replaceAll("\\", "/").replace(/^\/+/, "");
	const Address = URL.parse(`/${Path}`, Origin);
	if (!Address || Address.origin !== Origin || Address.pathname.startsWith("/api/")) return Origin;
	return Address.href;
}
