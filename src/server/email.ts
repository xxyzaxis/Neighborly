import "server-only";

import { eq } from "drizzle-orm";

import { MakeT, type Params } from "@/i18n";

import { Db, Tables } from "./db";
import { Env } from "./env";
import { LogError } from "./observability";

export const EmailOrder = { account: 0, urgent: 1, normal: 2, digest: 3 };
export type EmailUrgency = keyof typeof EmailOrder;
export type EmailContent = { Subject: string; Intro: string; Lines?: { Heading: string; Items: { Text: string; Url?: string; Meta?: string }[] }[]; Action?: string; Url?: string; Outro?: string; Values?: Params; UnsubscribeUrl?: string; Urgency?: EmailUrgency };

function Escape(Value: string) {
	return Value.replace(/[&<>"']/g, (Character) => `&#${Character.charCodeAt(0)};`);
}

export function ComposeEmail(To: string, Content: EmailContent, Language: "en" | "sk") {
	const T = MakeT(Language);
	const Say = (Key: string) => T(Key, Content.Values);
	const Sections = Content.Lines ?? [];
	const Text = [Say(Content.Intro), ...Sections.flatMap((Section) => ["", Say(Section.Heading), ...Section.Items.map((Item) => `- ${Item.Text}${Item.Meta ? ` (${Item.Meta})` : ""}${Item.Url ? `\n  ${Item.Url}` : ""}`)]), "", Content.Action && Content.Url ? `${Say(Content.Action)}: ${Content.Url}` : "", Content.Outro ? `\n${Say(Content.Outro)}` : "", Content.UnsubscribeUrl ? `\n${T("Stop these emails")}: ${Content.UnsubscribeUrl}` : ""].join("\n");
	const SectionHtml = Sections.map((Section) => `<h2 style="font-size:15px;margin:28px 0 8px;color:#1f2421">${Escape(Say(Section.Heading))}</h2>${Section.Items.map((Item) => `<p style="margin:0;padding:10px 0;border-top:1px solid #e7e3db">${Item.Url ? `<a href="${Escape(Item.Url)}" style="color:#1f2421;text-decoration:none;font-weight:600">${Escape(Item.Text)}</a>` : Escape(Item.Text)}${Item.Meta ? `<br><span style="color:#646a64;font-size:13px">${Escape(Item.Meta)}</span>` : ""}</p>`).join("")}`).join("");
	const Html = `<!doctype html><html lang="${T.Language}"><body style="margin:0;background:#faf8f4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2421;font-size:15px;line-height:1.55"><div style="max-width:520px;margin:0 auto;padding:36px 24px"><p style="font-weight:700;color:#1f6b52;font-size:17px;margin:0 0 24px">Neighborly</p><p style="margin:0">${Escape(Say(Content.Intro))}</p>${SectionHtml}${Content.Action && Content.Url ? `<p style="margin:28px 0"><a href="${Escape(Content.Url)}" style="background:#1f6b52;color:#fff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;display:inline-block">${Escape(Say(Content.Action))}</a></p>` : ""}${Content.Outro ? `<p style="color:#646a64;font-size:13px;margin-top:28px">${Escape(Say(Content.Outro))}</p>` : ""}${Content.UnsubscribeUrl ? `<p style="font-size:13px;margin-top:12px"><a href="${Escape(Content.UnsubscribeUrl)}" style="color:#646a64">${Escape(T("Stop these emails"))}</a></p>` : ""}</div></body></html>`;
	return { ToAddress: To, Subject: Say(Content.Subject), Text, Html, UnsubscribeUrl: Content.UnsubscribeUrl, Priority: EmailOrder[Content.Urgency ?? "normal"] };
}

export async function QueueEmail(UserId: string | null, To: string, Content: EmailContent, Language?: "en" | "sk") {
	const [Profile] = UserId && !Language ? await Db.select({ Language: Tables.Profiles.Language }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, UserId)) : [];
	await Db.insert(Tables.EmailOutbox).values(ComposeEmail(To, Content, Language ?? (Profile?.Language === "sk" ? "sk" : "en")));
	if (Env.SMTP_URL) void import("./services/delivery").then((Delivery) => Delivery.SendEmails()).catch((Caught) => LogError("email", Caught));
}
