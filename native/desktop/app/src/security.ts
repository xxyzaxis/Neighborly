import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { app, dialog, protocol, session, shell, type WebContents } from "electron";

import { IsInside, OfflineAddress, OfflineFolder } from "./setup.js";
import { Read, Save } from "./store.js";
import { T } from "./text.js";

export const Partition = "persist:neighborly";
const OfflineFiles: Record<string, string> = { "/index.html": "text/html; charset=utf-8", "/offline.css": "text/css; charset=utf-8", "/offline.js": "text/javascript; charset=utf-8" };

protocol.registerSchemesAsPrivileged([{ scheme: "neighborly-offline", privileges: { standard: true, secure: true } }]);

async function ServeOffline(Request: Request) {
	const Path = new URL(Request.url).pathname;
	const Type = OfflineFiles[Path];
	if (!Type) return new Response(null, { status: 404 });
	return new Response(new Uint8Array(await readFile(join(OfflineFolder, Path))), { headers: { "Content-Type": Type } });
}

export function OpenOutside(Address: string) {
	const Target = URL.parse(Address);
	if (Target && ["https:", "http:", "mailto:", "tel:"].includes(Target.protocol)) void shell.openExternal(Target.href);
}

function Guard(Contents: WebContents) {
	const Check = (Event: { preventDefault: () => void; url: string; isMainFrame: boolean }) => {
		if (IsInside(Event.url) || Event.url.split("?")[0] === OfflineAddress) return;
		Event.preventDefault();
		if (Event.isMainFrame) OpenOutside(Event.url);
	};
	Contents.on("will-navigate", Check);
	Contents.on("will-redirect", Check);
	Contents.on("will-frame-navigate", (Event) => {
		if (!Event.isMainFrame) Check(Event);
	});
	Contents.on("will-attach-webview", (Event) => Event.preventDefault());
	Contents.setWindowOpenHandler(({ url: Address }) => {
		if (IsInside(Address)) setImmediate(() => void Contents.loadURL(Address).catch(() => {}));
		else OpenOutside(Address);
		return { action: "deny" };
	});
}

async function AskForLocation() {
	if (Read().CanLocate) return true;
	const Answer = await dialog.showMessageBox({
		type: "question",
		message: T("Share your location with Neighborly?"),
		detail: T("It is used to center the map on your surroundings. Your exact location is never shown to neighbors."),
		buttons: [T("Allow"), T("Not now")],
		defaultId: 0,
		cancelId: 1,
	});
	if (Answer.response === 0) Save({ CanLocate: true });
	return Answer.response === 0;
}

export function Protect() {
	app.on("web-contents-created", (_Event, Contents) => Guard(Contents));
	const Session = session.fromPartition(Partition);
	Session.protocol.handle("neighborly-offline", ServeOffline);
	const Quiet = ["notifications", "clipboard-sanitized-write", "fullscreen"];
	Session.setPermissionRequestHandler((_Contents, Permission, Answer, Details) => {
		if (!Details.isMainFrame || !IsInside(Details.requestingUrl)) return Answer(false);
		if (Quiet.includes(Permission)) return Answer(true);
		if (Permission === "geolocation") return void AskForLocation().then(Answer, () => Answer(false));
		Answer(false);
	});
	Session.setPermissionCheckHandler((_Contents, Permission, From) => IsInside(From) && (Quiet.includes(Permission) || (Permission === "geolocation" && Read().CanLocate)));
	Session.setDevicePermissionHandler(() => false);
	const Agent = Session.getUserAgent().replace(/ (Electron|[Nn]eighborly(-desktop)?)\/\S+/g, "");
	Session.setUserAgent(`${Agent} NeighborlyDesktop/${app.getVersion()}`);
	if (process.platform !== "darwin") {
		const Wanted = ["sk", "en-US"].filter((Code) => Session.availableSpellCheckerLanguages.includes(Code));
		Session.setSpellCheckerLanguages(Wanted);
	}
	return Session;
}
