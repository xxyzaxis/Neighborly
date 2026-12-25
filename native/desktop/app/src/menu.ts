import { app, Menu, nativeImage, shell, Tray, type MenuItemConstructorOptions } from "electron";

import { Asset } from "./setup.js";
import { Read, Save } from "./store.js";
import { T } from "./text.js";

export type Actions = {
	Show: () => void;
	Open: (Path: string) => void;
	Back: () => void;
	Forward: () => void;
	Quit: () => void;
	Restart: () => void;
	CheckForUpdates: (() => void) | null;
	ReadAddress: () => string;
};

let Icon: Tray | null = null;

function UpdateItem(Actions: Actions, Ready: string | null): MenuItemConstructorOptions[] {
	if (Ready) return [{ label: T("Restart to update to {version}", { version: Ready }), click: Actions.Restart }];
	return Actions.CheckForUpdates ? [{ label: T("Check for updates"), click: Actions.CheckForUpdates }] : [];
}

function RunningItem(OnChange: () => void): MenuItemConstructorOptions {
	return {
		label: T("Keep running when the window is closed"),
		type: "checkbox",
		checked: Read().KeepsRunning,
		click: (Item) => {
			Save({ KeepsRunning: Item.checked });
			OnChange();
		},
	};
}

export function BuildMenus(Actions: Actions, Ready: string | null, Unread: number) {
	const IsMac = process.platform === "darwin";
	const Rebuild = () => BuildMenus(Actions, Ready, Unread);
	const Go = (Label: string, Path: string, Accelerator: string): MenuItemConstructorOptions => ({ label: T(Label), accelerator: Accelerator, click: () => Actions.Open(Path) });
	const Template: MenuItemConstructorOptions[] = [
		...(IsMac
			? [{
				label: "Neighborly",
				submenu: [
					{ role: "about", label: T("About Neighborly") },
					...UpdateItem(Actions, Ready),
					{ type: "separator" },
					{ role: "services" },
					{ type: "separator" },
					{ role: "hide", label: T("Hide Neighborly") },
					{ role: "hideOthers", label: T("Hide others") },
					{ role: "unhide", label: T("Show all") },
					{ type: "separator" },
					{ label: T("Quit"), accelerator: "Command+Q", click: Actions.Quit },
				],
			} satisfies MenuItemConstructorOptions]
			: []),
		{
			label: T("File"),
			submenu: [
				{ role: "close", label: T("Close window") },
				...(IsMac ? [] : [RunningItem(Rebuild), { type: "separator" } as const, { label: T("Quit"), accelerator: "Ctrl+Q", click: Actions.Quit }]),
			],
		},
		{
			label: T("Edit"),
			submenu: [
				{ role: "undo", label: T("Undo") },
				{ role: "redo", label: T("Redo") },
				{ type: "separator" },
				{ role: "cut", label: T("Cut") },
				{ role: "copy", label: T("Copy") },
				{ role: "paste", label: T("Paste") },
				{ role: "pasteAndMatchStyle", label: T("Paste without formatting") },
				{ role: "selectAll", label: T("Select all") },
			],
		},
		{
			label: T("View"),
			submenu: [
				{ role: "reload", label: T("Reload") },
				{ type: "separator" },
				{ role: "resetZoom", label: T("Actual size") },
				{ role: "zoomIn", label: T("Zoom in") },
				{ role: "zoomOut", label: T("Zoom out") },
				{ type: "separator" },
				{ role: "togglefullscreen", label: T("Full screen") },
				...(app.isPackaged ? [] : [{ role: "toggleDevTools" } as const]),
			],
		},
		{
			label: T("Go"),
			submenu: [
				{ label: T("Back"), accelerator: IsMac ? "Command+[" : "Alt+Left", click: Actions.Back },
				{ label: T("Forward"), accelerator: IsMac ? "Command+]" : "Alt+Right", click: Actions.Forward },
				{ type: "separator" },
				Go("Home", "/home", "CmdOrCtrl+1"),
				Go("Events", "/events", "CmdOrCtrl+2"),
				Go("Messages", "/messages", "CmdOrCtrl+3"),
				Go("Notifications", "/notifications", "CmdOrCtrl+4"),
			],
		},
		{ role: "windowMenu", label: T("Window") },
		{
			role: "help",
			label: T("Help"),
			submenu: [
				{ label: T("Open in browser"), click: () => void shell.openExternal(Actions.ReadAddress()) },
				...(IsMac ? [] : [...UpdateItem(Actions, Ready), { role: "about", label: T("About Neighborly") } as const]),
			],
		},
	];
	Menu.setApplicationMenu(Menu.buildFromTemplate(Template));

	if (!Icon) {
		const Image = nativeImage.createFromPath(Asset(IsMac ? "trayTemplate.png" : "tray.png"));
		if (IsMac) Image.setTemplateImage(true);
		Icon = new Tray(Image);
		Icon.on("click", Actions.Show);
	}
	Icon.setToolTip(Unread > 0 ? `Neighborly, ${T("{count} unread", { count: Unread })}` : "Neighborly");
	Icon.setContextMenu(Menu.buildFromTemplate([
		{ label: T("Open Neighborly"), click: Actions.Show },
		{ label: Unread > 0 ? `${T("Notifications")} (${Unread})` : T("Notifications"), click: () => Actions.Open("/notifications") },
		{ type: "separator" },
		...UpdateItem(Actions, Ready),
		RunningItem(Rebuild),
		{ type: "separator" },
		{ label: T("Quit"), click: Actions.Quit },
	]));
}
