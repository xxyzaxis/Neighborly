import { FormatBytes, Translate, type Language } from "./text.js";

type Stage = "Checking" | "Downloading" | "Verifying" | "Installing" | "Launching" | "Current" | "UpdateReady" | "Offline" | "Restored" | "Failed" | "Removing" | "Removed";
type View = {
	Stage: Stage;
	Installed: string | null;
	Target: string | null;
	Done: number;
	Total: number;
	Speed: number;
	Remaining: number | null;
	Code: string | null;
	Needed: number;
	Available: number;
	Launcher: string;
	Language: Language;
	Autostart: boolean;
	Platform: string;
	Theme: "light" | "dark" | null;
	IsSettingsOpen: boolean;
};
type Words = [string, Record<string, string | number>?];
type Scene = { Title: Words; Body: Words; Buttons?: [string, string][]; Light: number | "wave" | "progress"; IsAlert?: boolean };

declare global {
	interface Window {
		__TAURI__: {
			core: { invoke: <Result>(Name: string, Input?: Record<string, unknown>) => Promise<Result> };
			event: { listen: <Data>(Name: string, Receive: (Event: { payload: Data }) => void) => Promise<() => void> };
		};
	}
}

const Find = <Kind extends Element = HTMLElement>(Selector: string) => document.querySelector<Kind>(Selector)!;
const Act = (Action: string, Value?: string) => window.__TAURI__.core.invoke("act", { action: Action, value: Value ?? null });

let Current: View;
let Shown = "";
let Panel: "None" | "Settings" | "Remove" = "None";
let WasAsked = false;

const T = (Key: string, Values?: Record<string, string | number>) => Translate(Current.Language, Key, Values);
const Bytes = (Amount: number) => FormatBytes(Current.Language, Amount);

function DescribeFailure(): Scene {
	const Retry: [string, string] = ["Try again", "Retry"];
	const Known: Record<string, Scene> = {
		offline: { Title: ["No internet connection"], Body: ["Check your connection and try again. The download continues where it stopped."], Light: 0 },
		server: { Title: ["The server is not responding"], Body: ["This is on our side. Please try again in a few minutes."], Light: 0 },
		space: { Title: ["Not enough disk space"], Body: Current.Needed > 0 ? ["Neighborly needs {needed} and this computer has {available} free. Free up some space and try again.", { needed: Bytes(Current.Needed), available: Bytes(Current.Available) }] : ["Free up some space and try again."], Light: 0 },
		corrupt: { Title: ["The download was damaged"], Body: ["We deleted the damaged file. Try again to download it from the start."], Light: 0 },
		signature: { Title: ["This update cannot be trusted"], Body: ["It is not signed by Neighborly, so nothing was installed. Try a different network, such as your home internet."], Light: 0 },
		expired: { Title: ["The update information is out of date"], Body: ["Check that the date and time on this computer are right, then try again."], Light: 0 },
		no_release: { Title: ["No version for this computer yet"], Body: ["You can use Neighborly in your web browser."], Light: 0 },
		disk: { Title: ["Neighborly cannot save files"], Body: ["Check that you can write to your user folder and that security software is not blocking Neighborly."], Light: 0 },
		start: { Title: ["Neighborly did not start"], Body: ["Try again. If it keeps happening, reinstall it. You will not lose anything in your account."], Buttons: [Retry, ["Reinstall", "Repair"]], Light: 0 },
		sandbox: { Title: ["This system blocks the app's protection"], Body: ["Install Neighborly from the .deb package, which sets the needed permission, then try again."], Light: 0 },
		libraries: { Title: ["A system library is missing"], Body: ["Install Neighborly from the .deb or .rpm package, which adds what is needed, then try again."], Light: 0 },
	};
	const Same: Record<string, string> = { insecure: "signature", downgrade: "signature", unsafe: "signature" };
	const Code = Current.Code ?? "";
	const Found = Known[Same[Code] ?? Code] ?? { Title: ["Something went wrong"], Body: ["Please try again in a few minutes."], Light: 0 };
	return { Buttons: [Retry], ...Found, IsAlert: true };
}

function Describe(): Scene {
	const Installed = Current.Installed ?? "";
	const Target = Current.Target ?? "";
	switch (Current.Stage) {
		case "Checking":
			return Installed ? { Title: ["Checking for updates"], Body: ["This takes a moment."], Light: "wave" } : { Title: ["Getting Neighborly ready"], Body: ["Looking for the latest version."], Light: "wave" };
		case "Downloading":
			return Installed
				? { Title: ["Downloading version {version}", { version: Target }], Body: ["You can close this window and continue later."], Light: "progress" }
				: { Title: ["Downloading Neighborly"], Body: ["You only need to do this once. You can close this window and continue later."], Light: "progress" };
		case "Verifying":
			return { Title: ["Checking the download"], Body: ["Making sure every file is genuine."], Light: "progress" };
		case "Installing":
			return { Title: ["Installing"], Body: ["Almost there."], Light: "progress" };
		case "Launching":
			return { Title: ["Starting Neighborly"], Body: ["Your neighborhood opens in a moment."], Light: 1 };
		case "Current":
			return { Title: ["You have the latest version"], Body: ["Neighborly {version} is up to date.", { version: Installed }], Buttons: [["Done", "Close"]], Light: 1 };
		case "UpdateReady":
			return { Title: ["Version {version} is ready", { version: Target }], Body: ["It opens the next time you start Neighborly, or you can restart now."], Buttons: [["Restart now", "Restart"], ["Later", "Close"]], Light: 1 };
		case "Offline":
			return { Title: ["You are offline"], Body: ["Starting version {version} from this computer.", { version: Installed }], Light: 0.2 };
		case "Restored":
			return { Title: ["Back to version {version}", { version: Installed }], Body: ["Version {version} did not start, so we returned to the one that works.", { version: Target }], Light: 1 };
		case "Removing":
			return { Title: ["Removing Neighborly"], Body: ["This takes a moment."], Light: 0 };
		case "Removed":
			return { Title: ["Neighborly is removed"], Body: ["This window closes by itself."], Light: 0 };
		case "Failed":
			return DescribeFailure();
	}
}

function DescribeRemaining() {
	if (Current.Remaining === null) return "";
	const Minutes = Math.ceil(Current.Remaining / 60);
	if (Current.Remaining < 60) return T("Less than a minute left");
	if (Minutes > 60) return T("More than an hour left");
	return T(Minutes === 1 ? "{n} minute left" : "{n} minutes left", { n: Minutes });
}

function DrawButtons(Buttons: [string, string][]) {
	const Row = Find("#buttons");
	Row.replaceChildren(...Buttons.map(([Label, Action], Index) => {
		const Button = document.createElement("button");
		Button.type = "button";
		Button.className = Index === 0 ? "button primary" : "button";
		Button.textContent = T(Label);
		Button.addEventListener("click", () => void Act(Action));
		return Button;
	}));
	Row.hidden = Buttons.length === 0;
	if (Panel === "None") Row.querySelector("button")?.focus();
}

function DrawStreet(Scene: Scene) {
	const Street = Find<SVGSVGElement>("#street");
	const Bar = Find("#bar");
	const Fraction = Current.Total > 0 ? Math.min(1, Current.Done / Current.Total) : 0;
	const Reach = Scene.Light === "progress" ? (Current.Stage === "Downloading" ? Fraction : 1) : Scene.Light === "wave" ? 0 : Scene.Light;
	Street.classList.toggle("wave", Scene.Light === "wave");
	document.querySelectorAll<SVGGElement>("#street [data-at]").forEach((Home) => Home.classList.toggle("lit", Reach >= Number(Home.dataset["at"])));
	const HasProgress = Scene.Light === "progress";
	Find("#fill").style.transform = `scaleX(${HasProgress ? Fraction : Scene.Light === 1 ? 1 : 0})`;
	Bar.toggleAttribute("aria-hidden", !HasProgress);
	Bar.setAttribute("aria-valuenow", String(Math.round(Fraction * 100)));
	Bar.setAttribute("aria-label", T("Progress"));
}

function Draw() {
	document.documentElement.lang = Current.Language;
	document.documentElement.dataset["platform"] = Current.Platform;
	if (Current.Theme) document.documentElement.dataset["theme"] = Current.Theme;
	document.querySelectorAll<HTMLElement>("[data-text]").forEach((Element) => {
		const Text = T(Element.dataset["text"]!);
		if (Element.textContent !== Text) Element.textContent = Text;
	});
	document.querySelectorAll<HTMLElement>("[data-label]").forEach((Element) => {
		Element.setAttribute("aria-label", T(Element.dataset["label"]!));
		Element.title = T(Element.dataset["label"]!);
	});
	const Scene = Describe();
	const Key = JSON.stringify([Scene.Title, Scene.Body, Scene.Buttons, Current.Language]);
	if (Key !== Shown) {
		Shown = Key;
		Find("#title").textContent = T(...Scene.Title);
		Find("#body").textContent = T(...Scene.Body);
		Find("#mark").hidden = !Scene.IsAlert;
		DrawButtons(Scene.Buttons ?? []);
	}
	DrawStreet(Scene);
	const IsDownloading = Current.Stage === "Downloading" && Current.Total > 0;
	Find("#amount").textContent = IsDownloading ? T("{done} of {total}", { done: Bytes(Current.Done), total: Bytes(Current.Total) }) : Current.Installed ? T("Version {version}", { version: Current.Installed }) : "";
	Find("#speed").textContent = IsDownloading && Current.Speed > 1024 ? T("{speed} per second", { speed: Bytes(Current.Speed) }) : "";
	Find("#remaining").textContent = IsDownloading ? DescribeRemaining() : "";
	Find<HTMLSelectElement>("#language").value = Current.Language;
	Find<HTMLInputElement>("#autostart").checked = Current.Autostart;
	Find("#versions").textContent = Current.Installed ? T("Neighborly {version}, launcher {launcher}", { version: Current.Installed, launcher: Current.Launcher }) : T("Launcher {launcher}", { launcher: Current.Launcher });
	const IsBusy = ["Checking", "Downloading", "Verifying", "Installing", "Launching", "Offline", "Restored", "Removing", "Removed"].includes(Current.Stage);
	document.querySelectorAll<HTMLButtonElement>("[data-idle]").forEach((Button) => (Button.disabled = IsBusy));
	if (Current.IsSettingsOpen && !WasAsked) OpenPanel("Settings");
	WasAsked = Current.IsSettingsOpen;
}

function OpenPanel(Next: typeof Panel) {
	const Last = Panel;
	Panel = Next;
	Find("#status").hidden = Next !== "None";
	Find("#settings").hidden = Next !== "Settings";
	Find("#remove").hidden = Next !== "Remove";
	Find("#open").setAttribute("aria-expanded", String(Next !== "None"));
	document.body.classList.toggle("calm", Next !== "None");
	if (Next === "Settings") Find(Last === "Remove" ? "#ask" : "#settings h1").focus();
	if (Next === "Remove") Find("#remove h1").focus();
	if (Next === "None") (Find("#buttons").querySelector("button") ?? Find("#open")).focus();
}

function Listen() {
	Find("#close").addEventListener("click", () => void Act("Close"));
	Find("#minimize").addEventListener("click", () => void Act("Minimize"));
	Find("#open").addEventListener("click", () => OpenPanel(Panel === "None" ? "Settings" : "None"));
	Find("#back").addEventListener("click", () => OpenPanel("None"));
	Find("#ask").addEventListener("click", () => OpenPanel("Remove"));
	Find("#keep").addEventListener("click", () => OpenPanel("Settings"));
	Find("#check").addEventListener("click", () => {
		OpenPanel("None");
		void Act("Check");
	});
	Find("#repair").addEventListener("click", () => {
		OpenPanel("None");
		void Act("Repair");
	});
	Find("#confirm").addEventListener("click", () => {
		const IsEverything = Find<HTMLInputElement>("#everything").checked;
		OpenPanel("None");
		void Act("Uninstall", IsEverything ? "Everything" : "Program");
	});
	Find<HTMLSelectElement>("#language").addEventListener("change", (Event) => void Act("Language", (Event.target as HTMLSelectElement).value));
	Find<HTMLInputElement>("#autostart").addEventListener("change", (Event) => void Act("Autostart", (Event.target as HTMLInputElement).checked ? "On" : "Off"));
	document.addEventListener("keydown", (Event) => {
		if (Event.key === "Escape" && Panel !== "None") OpenPanel(Panel === "Remove" ? "Settings" : "None");
	});
	document.addEventListener("contextmenu", (Event) => Event.preventDefault());
}

async function Begin() {
	await window.__TAURI__.event.listen<View>("view", (Event) => {
		Current = Event.payload;
		Draw();
	});
	Current = await window.__TAURI__.core.invoke<View>("read_view");
	Listen();
	Draw();
	await Promise.race([document.fonts.ready, new Promise((Done) => setTimeout(Done, 400))]);
	await Act("Shown");
}

void Begin();
