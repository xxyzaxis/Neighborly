import { AsyncLocalStorage } from "node:async_hooks";

import { DurableObject } from "cloudflare:workers";

const Scopes = (globalThis.NeighborlyScopes ??= new AsyncLocalStorage());
const Encoder = new TextEncoder();
const Go = (Path, Cookies = []) => {
	const Answer = new Response(null, { status: 303, headers: { location: Path, "cache-control": "no-store" } });
	for (const Cookie of Cookies) Answer.headers.append("set-cookie", Cookie);
	return Answer;
};
const ReadCookies = (Request) => Object.fromEntries((Request.headers.get("cookie") ?? "").split(/;\s*/).filter(Boolean).map((Part) => [Part.slice(0, Part.indexOf("=")), Part.slice(Part.indexOf("=") + 1)]));
const DemoPath = (Request) => {
	const Chosen = ReadCookies(Request).language;
	return Chosen === "sk" || (Chosen !== "en" && /^(sk|cs)/i.test(Request.headers.get("accept-language") ?? "")) ? "/sk/demo" : "/demo";
};

export class AppServer extends DurableObject {
	constructor(Context, Env) {
		super(Context, Env);
		this.Swept = new Map();
	}

	async Sign(Purpose, Id) {
		this.Key ??= await crypto.subtle.importKey("raw", Encoder.encode(this.env.COPY_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
		const Body = new Uint8Array(await crypto.subtle.sign("HMAC", this.Key, Encoder.encode(`${Purpose}:${Id}`)));
		return `${Id}.${Buffer.from(Body.subarray(0, 18)).toString("base64url")}`;
	}

	async Check(Purpose, Token) {
		const Id = /^([0-9a-f]{32})\.[\w-]{24}$/.exec(Token ?? "")?.[1];
		if (!Id) return null;
		const Expected = Encoder.encode(await this.Sign(Purpose, Id));
		const Given = Encoder.encode(Token);
		return Expected.length === Given.length && crypto.subtle.timingSafeEqual(Expected, Given) ? Id : null;
	}

	CopyCookie(Token) {
		return `demo=${Token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=172800${this.env.APP_URL.startsWith("https:") ? "; Secure" : ""}`;
	}

	Reach(Id) {
		return this.env.COPIES.get(this.env.COPIES.idFromName(Id));
	}

	async fetch(Request) {
		this.Next ??= import("./server.js").then((Module) => Module.default);
		const Address = new URL(Request.url);
		const Path = Address.pathname;
		if (Path.startsWith("/api/jobs") || Path.startsWith("/dev/")) return new Response(null, { status: 404 });
		if (Path.startsWith("/demo/join/")) {
			const Joined = await this.Check("join", Path.slice(11));
			return Joined ? Go(DemoPath(Request), [this.CopyCookie(await this.Sign("copy", Joined))]) : Go(DemoPath(Request));
		}
		const Id = await this.Check("copy", ReadCookies(Request).demo);
		const Session = Id ? await this.Reach(Id).Open() : null;
		const IsOpen = /^\/($|(demo|login|register|forgot|reset|verify|how-it-works|for-organizations|for-business|pricing|faq|about|guidelines|privacy|terms|cookies|_next)(\/|$)|opengraph-image|manifest|icon|apple-icon|robots)/.test(Path);
		if (!Session && !IsOpen) return Request.headers.get("sec-fetch-dest") === "document" || /text\/html/.test(Request.headers.get("accept") ?? "") ? Go(DemoPath(Request)) : new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
		return this.Render(Request, Id, Session);
	}

	async Render(Request, Id, Session) {
		const Cookies = [];
		const Address = Request.headers.get("cf-connecting-ip") ?? "local";
		const Scope = {
			CopyId: Session ? Id : null,
			Session,
			Picture: null,
			ShareToken: Session ? await this.Sign("join", Id) : null,
			Prepare: async () => {
				if (Scope.Session) return "ready";
				const New = await this.env.LIST.get(this.env.LIST.idFromName("all")).Admit(Address);
				if (!New) return "busy";
				await this.Reach(New).Create();
				Scope.CopyId = New;
				Scope.Session = await this.Reach(New).Open();
				Cookies.push(this.CopyCookie(await this.Sign("copy", New)));
				return "ready";
			},
			Convert: async (Input) => this.env.PICTURES.get(this.env.PICTURES.idFromName("all")).Convert(Input),
		};
		const Headers_ = new Headers(Request.headers);
		for (const Name of [...Headers_.keys()]) if (/^(cf-|x-real-ip|x-forwarded-for|true-client-ip)/.test(Name)) Headers_.delete(Name);
		if (!Session) Headers_.set("cookie", (Headers_.get("cookie") ?? "").split(/;\s*/).filter((Part) => Part.startsWith("language=")).join("; "));
		const Close = () => {
			Scope.Session?.[Symbol.dispose]?.();
			Scope.Session = null;
		};
		const Pending = [];
		const Context = { waitUntil: (Work) => void Pending.push(Work), passThroughOnException() {}, props: {} };
		const Finish = async () => {
			for (let Done = 0; Done < Pending.length; Done++) await Promise.resolve(Pending[Done]).catch(() => null);
			if (Scope.CopyId) await this.Sweep(Scope).catch((Caught) => console.error("[jobs]", Caught));
			Close();
		};
		try {
			const Next = await this.Next;
			const Answer = await Scopes.run(Scope, () => Next.fetch(new globalThis.Request(Request.url, { method: Request.method, headers: Headers_, body: Request.body, redirect: "manual", signal: Request.signal }), this.env, Context));
			const Outgoing = new Headers(Answer.headers);
			for (const Cookie of Cookies) Outgoing.append("set-cookie", Cookie);
			Outgoing.set("x-robots-tag", "noindex, nofollow");
			if (Scope.Picture && Answer.status === 200) {
				Outgoing.set("x-picture", Scope.Picture);
				this.ctx.waitUntil(Finish());
				return new Response(null, { status: 200, headers: Outgoing });
			}
			if (!Answer.body) {
				this.ctx.waitUntil(Finish());
				return new Response(null, { status: Answer.status, headers: Outgoing });
			}
			const { readable: Readable, writable: Writable } = new TransformStream();
			this.ctx.waitUntil(Answer.body.pipeTo(Writable).catch(() => null).then(Finish));
			return new Response(Readable, { status: Answer.status, headers: Outgoing });
		} catch (Caught) {
			Close();
			console.error("[render]", Caught);
			throw Caught;
		}
	}

	async Sweep(Scope) {
		const Now = Date.now();
		if (Now - (this.Swept.get(Scope.CopyId) ?? 0) < 300_000) return;
		if (this.Swept.size > 500) this.Swept.clear();
		this.Swept.set(Scope.CopyId, Now);
		const Next = await this.Next;
		const Answer = await Scopes.run(Scope, () => Next.fetch(new Request(`${this.env.APP_URL}/api/jobs`, { method: "POST", headers: { authorization: `Bearer ${this.env.CRON_SECRET}` } }), this.env, { waitUntil() {}, passThroughOnException() {}, props: {} }));
		await Answer.arrayBuffer();
	}
}

export default {
	fetch(Request, Env) {
		return Env.APP.get(Env.APP.idFromName("one"), { locationHint: "weur" }).fetch(Request);
	},
};
