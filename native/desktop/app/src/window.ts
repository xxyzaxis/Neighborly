import { BrowserWindow, clipboard, Menu, nativeTheme, screen, type MenuItemConstructorOptions } from "electron";

import { Partition } from "./security.js";
import { Asset, IsInside, OfflineAddress, Origin, PreloadPath } from "./setup.js";
import { Read, Save } from "./store.js";
import { Language, T } from "./text.js";

const Background = () => (nativeTheme.shouldUseDarkColors ? "#131614" : "#faf8f4");

function RestoreBounds() {
	const Saved = Read().Bounds;
	if (!Saved) return { width: 1280, height: 860 };
	const Area = screen.getDisplayMatching(Saved).workArea;
	const IsVisible = Saved.x < Area.x + Area.width - 80 && Saved.x + Saved.width > Area.x + 80 && Saved.y >= Area.y - 10 && Saved.y < Area.y + Area.height - 80;
	return IsVisible ? Saved : { width: Math.min(Saved.width, Area.width), height: Math.min(Saved.height, Area.height) };
}

function ShowContextMenu(Window: BrowserWindow) {
	const Contents = Window.webContents;
	Contents.on("context-menu", (_Event, Place) => {
		const Items: MenuItemConstructorOptions[] = [];
		if (Place.misspelledWord) {
			for (const Word of Place.dictionarySuggestions.slice(0, 5)) Items.push({ label: Word, click: () => Contents.replaceMisspelling(Word) });
			if (Items.length === 0) Items.push({ label: T("No suggestions"), enabled: false });
			Items.push({ label: T("Add to dictionary"), click: () => Contents.session.addWordToSpellCheckerDictionary(Place.misspelledWord) }, { type: "separator" });
		}
		if (Place.isEditable) Items.push({ role: "undo", label: T("Undo") }, { type: "separator" }, { role: "cut", label: T("Cut") });
		if (Place.isEditable || Place.selectionText) Items.push({ role: "copy", label: T("Copy") });
		if (Place.isEditable) Items.push({ role: "paste", label: T("Paste") }, { role: "selectAll", label: T("Select all") });
		if (/^(https?|mailto):/.test(Place.linkURL)) Items.push({ label: T("Copy link"), click: () => clipboard.writeText(Place.linkURL) });
		if (Place.mediaType === "image") Items.push({ label: T("Copy image"), click: () => Contents.copyImageAt(Place.x, Place.y) });
		if (Items.length > 0) Menu.buildFromTemplate(Items).popup({ window: Window });
	});
}

export function CreateWindow(Address: string, OnShown: () => void, OnClosing: (Event: { preventDefault: () => void }) => void) {
	const Window = new BrowserWindow({
		...RestoreBounds(),
		minWidth: 360,
		minHeight: 480,
		show: false,
		title: "Neighborly",
		backgroundColor: Background(),
		autoHideMenuBar: true,
		...(process.platform === "linux" ? { icon: Asset("icon.png") } : {}),
		webPreferences: {
			partition: Partition,
			preload: PreloadPath,
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			webviewTag: false,
			spellcheck: true,
			backgroundThrottling: false,
			navigateOnDragDrop: false,
			safeDialogs: true,
		},
	});
	const Contents = Window.webContents;
	let Wanted = Address;
	let Crashes = 0;
	let HasFailed = false;
	const ShowOffline = () => void Contents.loadURL(`${OfflineAddress}?${new URLSearchParams({ to: Wanted, language: Language() })}`).catch(() => {});
	const Patience = setTimeout(ShowOffline, 15_000);
	const Settle = () => {
		if (HasFailed) return;
		clearTimeout(Patience);
		OnShown();
	};

	Contents.on("did-start-navigation", (Event) => {
		if (Event.isMainFrame && !Event.isSameDocument) HasFailed = false;
		if (Event.isMainFrame && !Event.isSameDocument && IsInside(Event.url)) Wanted = Event.url;
	});
	Contents.on("dom-ready", Settle);
	Contents.on("did-fail-load", (_Event, Code, _Text, Failed, IsMainFrame) => {
		if (!IsMainFrame || Code === -3) return;
		HasFailed = true;
		if (IsInside(Failed)) ShowOffline();
	});
	Contents.on("render-process-gone", (_Event, Details) => {
		if (Details.reason === "clean-exit") return;
		Crashes += 1;
		if (Crashes <= 3) setTimeout(() => !Window.isDestroyed() && void Contents.loadURL(Wanted).catch(() => {}), 500);
	});
	nativeTheme.on("updated", () => !Window.isDestroyed() && Window.setBackgroundColor(Background()));

	let Timer: NodeJS.Timeout | undefined;
	const Remember = () => {
		clearTimeout(Timer);
		Timer = setTimeout(() => {
			if (!Window.isDestroyed() && !Window.isMinimized()) Save({ Bounds: Window.getNormalBounds(), IsMaximized: Window.isMaximized() });
		}, 400);
	};
	for (const Name of ["resize", "move", "maximize", "unmaximize"] as const) Window.on(Name as "resize", Remember);
	Window.on("close", OnClosing);
	ShowContextMenu(Window);
	if (Read().IsMaximized) Window.once("show", () => Window.maximize());
	void Contents.loadURL(Address).catch(() => {});
	return Window;
}

export const HomeAddress = () => `${Origin}/home`;
