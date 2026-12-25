const Options = new URL(self.location.href).searchParams;
const IsSlovak = Options.get("lang") === "sk";
const HasCache = Options.get("cache") !== "0";
const CacheName = "neighborly-static-1";

function Offline() {
	const Title = IsSlovak ? "Ste offline" : "You are offline";
	const Text = IsSlovak ? "Neighborly potrebuje pripojenie, aby ukázalo aktuálne správy zo susedstva." : "Neighborly needs a connection to show what is current in your neighborhood.";
	const Again = IsSlovak ? "Skúsiť znova" : "Try again";
	return new Response(`<!doctype html><html lang="${IsSlovak ? "sk" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${Title} | Neighborly</title><style>:root{color-scheme:light dark;--canvas:#faf8f4;--ink:#1f2421;--muted:#5f655f;--brand:#1f6b52;--on:#fff}@media(prefers-color-scheme:dark){:root{--canvas:#131614;--ink:#eceae4;--muted:#a0a69f;--brand:#67bd99;--on:#0d1f17}}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--canvas);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:22rem;padding:2rem 1.5rem}svg{width:44px;display:block}h1{font-size:1.5rem;line-height:1.25;letter-spacing:-.015em;margin:1.25rem 0 .5rem}p{color:var(--muted);margin:0 0 1.5rem}a{display:inline-flex;align-items:center;height:2.75rem;padding:0 1.25rem;border-radius:8px;background:var(--brand);color:var(--on);font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid var(--brand);outline-offset:3px}</style></head><body><main><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--brand)"/><path d="M7.5 23.5V14l5.25-4.5L18 14v9.5M18 17l3-2.6 3.5 3v6.1" fill="none" stroke="var(--on)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><h1>${Title}</h1><p>${Text}</p><a href="">${Again}</a></main><script>addEventListener("online",()=>location.reload());setInterval(()=>{if(navigator.onLine&&!document.hidden)fetch("/api/health",{cache:"no-store"}).then((Answer)=>Answer.ok&&location.reload()).catch(()=>null)},5000)</script></body></html>`, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
}

async function FromCache(Request) {
	const Store = await caches.open(CacheName);
	const Known = await Store.match(Request);
	if (Known) return Known;
	const Answer = await fetch(Request);
	if (Answer.ok && Answer.type === "basic") {
		await Store.put(Request, Answer.clone());
		const Keys = await Store.keys();
		if (Keys.length > 250) await Promise.all(Keys.slice(0, Keys.length - 250).map((Key) => Store.delete(Key)));
	}
	return Answer;
}

self.addEventListener("activate", (Event) => {
	Event.waitUntil(caches.keys().then((Names) => Promise.all(Names.filter((Name) => Name !== CacheName).map((Name) => caches.delete(Name)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (Event) => {
	const { request: Request } = Event;
	const Address = new URL(Request.url);
	if (Request.method !== "GET" || Address.origin !== self.location.origin) return;
	if (Request.mode === "navigate") Event.respondWith(fetch(Request).catch(Offline));
	else if (HasCache && /^\/(_next\/static|icons)\//.test(Address.pathname)) Event.respondWith(FromCache(Request));
});

self.addEventListener("push", (Event) => {
	const Notice = Event.data ? Event.data.json() : {};
	Event.waitUntil(self.registration.showNotification(Notice.Title || "Neighborly", { body: Notice.Body || "", tag: Notice.Tag, renotify: Boolean(Notice.Tag && Notice.IsUrgent), requireInteraction: Boolean(Notice.IsUrgent), icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", lang: IsSlovak ? "sk" : "en", data: { Url: Notice.Url || "/notifications" } }));
});

self.addEventListener("notificationclick", (Event) => {
	Event.notification.close();
	const Target = new URL(Event.notification.data?.Url || "/notifications", self.location.origin);
	if (Target.origin !== self.location.origin) return;
	Event.waitUntil((async () => {
		const Windows = await self.clients.matchAll({ type: "window" });
		const Open = Windows.find((Item) => Item.url === Target.href) ?? Windows[0];
		if (!Open) return self.clients.openWindow(Target.href);
		await Open.focus();
		if (Open.url !== Target.href) await Open.navigate(Target.href).catch(() => self.clients.openWindow(Target.href));
	})());
});

self.addEventListener("pushsubscriptionchange", (Event) => {
	const Previous = Event.oldSubscription;
	if (!Previous) return;
	Event.waitUntil(self.registration.pushManager.subscribe(Previous.options).then((Next) => fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Next) })));
});

async function Clear() {
	for (const Name of await caches.keys()) await caches.delete(Name);
	for (const Shown of await self.registration.getNotifications()) Shown.close();
	const Current = await self.registration.pushManager?.getSubscription();
	if (!Current) return;
	await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: Current.endpoint }) }).catch(() => null);
	await Current.unsubscribe();
}

self.addEventListener("message", (Event) => {
	if (Event.data === "clear") Event.waitUntil(Clear());
	if (Event.data === "update") self.skipWaiting();
});
