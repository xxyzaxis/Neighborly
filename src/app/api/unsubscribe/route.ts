import { MakeT, type Translate } from "@/i18n";
import { NotificationKinds } from "@/lib/catalog";
import { ApplyUnsubscribe, ReadUnsubscribe, type EmailTopic } from "@/server/services/delivery";

function Page(T: Translate, Title: string, Text: string, Button?: string) {
	const Body = `<!doctype html><html lang="${T.Language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${Title} | Neighborly</title><style>:root{color-scheme:light dark;--canvas:#faf8f4;--ink:#1f2421;--muted:#5f655f;--brand:#1f6b52;--on:#fff}@media(prefers-color-scheme:dark){:root{--canvas:#131614;--ink:#eceae4;--muted:#a0a69f;--brand:#67bd99;--on:#0d1f17}}body{margin:0;background:var(--canvas);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:26rem;margin:0 auto;padding:18vh 1.5rem 3rem}b{color:var(--brand)}h1{font-size:1.5rem;line-height:1.25;letter-spacing:-.015em;margin:1.5rem 0 .5rem}p{color:var(--muted);margin:0 0 1.5rem}button{height:2.75rem;border:0;border-radius:8px;background:var(--brand);color:var(--on);font:600 1rem system-ui,sans-serif;padding:0 1.25rem;cursor:pointer}a{color:var(--ink);display:inline-block;padding:.6rem 0}</style></head><body><main><b>Neighborly</b><h1>${Title}</h1><p>${Text}</p>${Button ? `<form method="post"><button>${Button}</button></form>` : ""}<a href="/settings/notifications">${T("Notification settings")}</a></main></body></html>`;
	return new Response(Body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });
}

function Describe(T: Translate, Topic: EmailTopic) {
	return Topic === "digest" ? T("Neighborhood summary") : Topic === "all" ? T("All notification emails and the summary") : T(NotificationKinds[Topic]);
}

function Broken(Request: Request) {
	const T = MakeT(/^(sk|cs)/i.test(Request.headers.get("accept-language") ?? "") ? "sk" : "en");
	return Page(T, T("This link does not work"), T("It may be cut off. You can change every email in your notification settings."));
}

export async function GET(Request: Request) {
	const Found = await ReadUnsubscribe(new URL(Request.url));
	if (!Found) return Broken(Request);
	const T = MakeT(Found.Language);
	return Page(T, T("Stop these emails?"), T("You will no longer get by email: {topic}. Notifications in the app stay as they are.", { topic: Describe(T, Found.Topic) }), T("Stop these emails"));
}

export async function POST(Request: Request) {
	const Found = await ReadUnsubscribe(new URL(Request.url));
	if (!Found) return Broken(Request);
	await ApplyUnsubscribe(Found.UserId, Found.Topic);
	const T = MakeT(Found.Language);
	return Page(T, T("Done, no more of these"), T("You will no longer get by email: {topic}. You can turn it back on at any time.", { topic: Describe(T, Found.Topic) }));
}
