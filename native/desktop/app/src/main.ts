import { spawn } from "node:child_process";

import { app, ipcMain, nativeImage, Notification, type BrowserWindow, type IpcMainEvent } from "electron";

import { ReportHealth } from "./health.js";
import { BuildMenus, type Actions } from "./menu.js";
import { Protect } from "./security.js";
import { Asset, IsInside, Origin, ReadArguments, ReadLink } from "./setup.js";
import { Read, Save } from "./store.js";
import { T } from "./text.js";
import { CreateWindow, HomeAddress } from "./window.js";

const Given = ReadArguments(process.argv.slice(1));
let Main: BrowserWindow | null = null;
let Unread = 0;
let UpdateReady: string | null = null;
let IsQuitting = false;
let NotedAt = 0;

function Show() {
	if (!Main) return;
	if (Main.isMinimized()) Main.restore();
	Main.show();
	Main.focus();
}

function Open(Address: string) {
	Show();
	void Main?.webContents.loadURL(Address).catch(() => {});
}

function Notify(Title: string, Body: string, Address: string | null, IsSilent = false) {
	if (!Notification.isSupported()) return;
	const Note = new Notification({ title: Title.slice(0, 120), body: Body.slice(0, 300), silent: IsSilent, ...(process.platform === "linux" ? { icon: Asset("icon.png") } : {}) });
	Note.on("click", () => (Address ? Open(Address) : Show()));
	Note.show();
}

function IsLauncherAlive() {
	if (!Given.LauncherProcess) return false;
	try {
		process.kill(Given.LauncherProcess, 0);
		return true;
	} catch {
		return false;
	}
}

function StartLauncher(...List: string[]) {
	if (Given.Launcher) spawn(Given.Launcher, List, { detached: true, stdio: "ignore" }).on("error", console.error).unref();
}

async function Leave(Code: number) {
	IsQuitting = true;
	await Main?.webContents.session.cookies.flushStore().catch(() => {});
	app.exit(Code);
}

function Restart() {
	if (IsLauncherAlive()) return void Leave(75);
	app.once("quit", () => StartLauncher());
	IsQuitting = true;
	app.quit();
}

const Actions: Actions = {
	Show,
	Open: (Path) => Open(Origin + Path),
	Back: () => Main?.webContents.navigationHistory.goBack(),
	Forward: () => Main?.webContents.navigationHistory.goForward(),
	Quit: () => {
		IsQuitting = true;
		app.quit();
	},
	Restart,
	CheckForUpdates: Given.Launcher ? () => StartLauncher("--check") : null,
	ReadAddress: () => {
		const Address = Main?.webContents.getURL() ?? "";
		return IsInside(Address) ? Address : Origin;
	},
};

function SetUnread(Count: number) {
	if (!Number.isSafeInteger(Count) || Count < 0 || Count === Unread) return;
	const IsMore = Count > Unread;
	Unread = Count;
	app.setBadgeCount(Count);
	if (process.platform === "win32") Main?.setOverlayIcon(Count > 0 ? nativeImage.createFromPath(Asset("overlay.png")) : null, Count > 0 ? T("{count} unread", { count: Count }) : "");
	BuildMenus(Actions, UpdateReady, Unread);
	if (IsMore && !Main?.isFocused() && Date.now() - NotedAt > 5000) {
		NotedAt = Date.now();
		setTimeout(() => {
			if (Date.now() - NotedAt >= 1400) Notify(T("New activity in your neighborhood"), T("Open Neighborly to see what is new."), `${Origin}/notifications`);
		}, 1500);
	}
}

function Follow(Next: ReturnType<typeof ReadArguments>) {
	if (Next.IsRestarting) return Restart();
	if (Next.IsQuitting) return Actions.Quit();
	if (Next.UpdateReady) {
		UpdateReady = Next.UpdateReady;
		return BuildMenus(Actions, UpdateReady, Unread);
	}
	if (Next.Link) return Open(ReadLink(Next.Link));
	if (!Next.IsHidden) Show();
}

function IsTrusted(Event: IpcMainEvent) {
	return Event.senderFrame !== null && Event.senderFrame === Main?.webContents.mainFrame && IsInside(Event.senderFrame.url);
}

async function Begin() {
	await app.whenReady();
	Protect();
	app.setAboutPanelOptions({ applicationName: "Neighborly", applicationVersion: app.getVersion(), copyright: "Neighborly", iconPath: Asset("icon.png") });
	BuildMenus(Actions, null, 0);
	let HasSettled = false;
	Main = CreateWindow(
		Given.Link ? ReadLink(Given.Link) : HomeAddress(),
		() => {
			if (HasSettled) return;
			HasSettled = true;
			if (!Given.IsHidden) Show();
			ReportHealth(Given, "Ready");
			if (Given.UpdatedFrom) Notify(T("Neighborly was updated"), T("You now have version {version}.", { version: app.getVersion() }), null, true);
		},
		(Event) => {
			if (IsQuitting) return;
			if (process.platform !== "darwin" && !Read().KeepsRunning) {
				IsQuitting = true;
				return app.quit();
			}
			Event.preventDefault();
			Main?.hide();
			if (process.platform !== "darwin" && !Read().HasSeenTray) {
				Save({ HasSeenTray: true });
				Notify(T("Neighborly is still running"), T("You will keep getting notifications. To quit, use the icon next to the clock."), null, true);
			}
		},
	);
	Main.webContents.on("page-title-updated", (_Event, Title) => {
		const Found = /^\((\d{1,5})\+?\)/.exec(Title);
		if (Found) SetUnread(Number(Found[1]));
	});
	ipcMain.on("unread", (Event, Count: unknown) => {
		if (IsTrusted(Event) && typeof Count === "number") SetUnread(Count);
	});
	ipcMain.on("notify", (Event, Note: { Title?: unknown; Body?: unknown; Path?: unknown } | null) => {
		if (!IsTrusted(Event) || typeof Note?.Title !== "string" || typeof Note.Body !== "string" || typeof Note.Path !== "string") return;
		NotedAt = Date.now();
		if (!Main?.isFocused()) Notify(Note.Title, Note.Body, ReadLink(Note.Path));
	});
}

app.setName("Neighborly");
app.setAppUserModelId("com.neighborly.desktop");
app.enableSandbox();
if (!app.requestSingleInstanceLock({ List: process.argv.slice(1) })) {
	ReportHealth(Given, "HandedOver");
	app.exit(0);
} else {
	app.on("second-instance", (_Event, _List, _Folder, Extra) => {
		const List = (Extra as { List?: unknown } | null)?.List;
		if (Array.isArray(List)) Follow(ReadArguments(List.filter((Item) => typeof Item === "string")));
	});
	app.on("activate", Show);
	app.on("before-quit", () => (IsQuitting = true));
	app.on("window-all-closed", () => app.quit());
	void Begin();
}
