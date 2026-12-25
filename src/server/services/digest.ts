import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { MakeT, type Translate } from "@/i18n";
import { IssueStatuses } from "@/lib/catalog";
import { FormatDate, FormatPrice } from "@/ui/time";

import { Db, Tables } from "../db";
import { EmailOrder } from "../email";
import { Env } from "../env";
import { NotBlocked, NotMuted, ReachesEntrance } from "../permissions";
import { UnsubscribeUrl } from "./delivery";

export type Period = "daily" | "weekly";
export type DigestChange = { Kind: "issue" | "poll" | "lost" | "event"; Title: string; Template: string; Params: Record<string, string>; Href: string };

const ListingInterests: Record<string, string[]> = { families: ["kids"], sports: ["sports", "vehicles"], pets: ["pets"], gardening: ["home"] };
const EventInterests: Record<string, string[]> = { families: ["kids"], sports: ["sports"], helping: ["volunteering"], gardening: ["volunteering", "workshop"], second_hand: ["garage_sale"], events: ["gathering", "celebration", "culture", "club"] };

function TextList(Values: string[]) {
	return sql`${sql.param(Values)}::text[]`;
}

export async function BuildDigest(Person: { Id: string; Interests: string[] }, Period: Period, Now = new Date()) {
	const Since = new Date(Now.getTime() - (Period === "daily" ? 1 : 7) * 86_400_000);
	const Until = new Date(Now.getTime() + (Period === "daily" ? 2 : 8) * 86_400_000);
	const Mine = await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(and(eq(Tables.Memberships.UserId, Person.Id), eq(Tables.Memberships.Status, "active"), eq(Tables.Memberships.Muted, false), sql`${Tables.Communities.DeletedAt} is null`));
	const In = sql`${sql.param(Mine.map((Row) => Row.Id))}::uuid[]`;
	const Size = Period === "daily" ? 3 : 5;
	const Welcome = (Column: ReturnType<typeof sql>) => sql`${NotBlocked(Person.Id, Column)} and ${NotMuted(Person.Id, Column)}`;
	const LivePost = sql`p.community_id = any(${In}) and p.removed_at is null and p.deleted_at is null and p.publish_at <= ${Now} and (p.expires_at is null or p.expires_at > ${Now}) and not exists (select 1 from hidden_posts h where h.post_id = p.id and h.user_id = ${Person.Id}) and ${ReachesEntrance(Person.Id, sql`p`)}`;
	const GoodComment = sql`c.post_id = p.id and c.author_id is not null and c.author_id <> ${Person.Id} and c.removed_at is null and c.deleted_at is null and ${Welcome(sql`c.author_id`)}`;
	const WantsEverything = Person.Interests.includes("second_hand");
	const Categories = [...new Set(Person.Interests.flatMap((Name) => ListingInterests[Name] ?? []))];
	const EventCategories = [...new Set(Person.Interests.flatMap((Name) => EventInterests[Name] ?? []))];
	const [Announcements, Events, Answers, Help, Listings, Issues, Polls, Lost, Cancelled, Newcomers] = await Promise.all([
		Db.execute<{ id: string; title: string; body: string; priority: "normal" | "important" | "urgent"; category: string; is_official: boolean; community: string; at: string; is_read: boolean; is_confirmed: boolean; is_done: boolean }>(sql`
			select p.id, p.title, left(p.body, 400) as body, p.priority, p.category, p.is_official, k.name as community, p.publish_at as at, r.post_id is not null as is_read, r.acknowledged_at is not null as is_confirmed,
				r.acknowledged_at is not null or (r.post_id is not null and p.priority = 'normal') as is_done
			from posts p join communities k on k.id = p.community_id left join announcement_reads r on r.post_id = p.id and r.user_id = ${Person.Id}
			where ${LivePost} and p.publish_at > ${Since} and p.author_id is distinct from ${Person.Id} and p.event_id is null and p.listing_id is null and p.issue_id is null and p.lost_item_id is null and p.poll_id is null
				and (p.is_official or p.category in ('announcement', 'safety')) and ${NotBlocked(Person.Id, sql`p.author_id`)}
			order by p.priority desc, is_done, p.is_official desc, p.publish_at desc limit ${Size}`),
		Db.execute<{ id: string; title: string; venue: string; starts_at: string; community: string; status: string | null; going: string; is_official: boolean }>(sql`
			select * from (
				select distinct on (coalesce(e.series_id, e.id)) e.id, e.title, e.venue, e.starts_at, k.name as community, a.status, e.is_official,
					(select count(*) from event_attendees g where g.event_id = e.id and g.status = 'going' and ${NotBlocked(Person.Id, sql`g.user_id`)}) as going,
					case when a.status = 'going' then 6 when a.status in ('maybe', 'waitlist') then 5 else 0 end + case when e.is_official then 2 else 0 end + case when e.promoted_until > ${Now} then 1 else 0 end + case when e.category = any(${TextList(EventCategories)}) then 2 else 0 end as score
				from events e join communities k on k.id = e.community_id left join event_attendees a on a.event_id = e.id and a.user_id = ${Person.Id}
				where (e.community_id = any(${In}) or (e.visibility = 'public' and a.status in ('going', 'maybe'))) and e.starts_at between ${Now} and ${Until} and e.cancelled_at is null and e.removed_at is null
					and a.status is distinct from 'declined' and (e.organizer_id is null or ${Welcome(sql`e.organizer_id`)})
				order by coalesce(e.series_id, e.id), e.starts_at) picked
			order by score desc, going desc, starts_at limit ${Size + 1}`),
		Db.execute<{ id: string; title: string; body: string; relation: "mine" | "followed" | "community"; replies: string; answer: string; answer_by: string; helpful: number }>(sql`
			select * from (
				select p.id, p.title, left(p.body, 200) as body,
					case when p.author_id = ${Person.Id} then 'mine' when exists (select 1 from post_follows f where f.post_id = p.id and f.user_id = ${Person.Id}) then 'followed' else 'community' end as relation,
					(select count(*) from comments c where ${GoodComment} and c.created_at between ${Since} and ${Now}) as replies, best.body as answer, best.name as answer_by, best.helpful_count as helpful
				from posts p join lateral (
					select left(c.body, 400) as body, u.name, c.helpful_count from comments c join "user" u on u.id = c.author_id where ${GoodComment} and c.created_at between ${Since} and ${Now}
					order by c.helpful_count desc, c.depth, c.created_at limit 1) best on true
				where ${LivePost} and p.last_activity_at > ${Since} and (p.author_id is null or ${Welcome(sql`p.author_id`)})
					and p.category in ('question', 'recommendation')) found
			where relation <> 'community' or helpful > 0
			order by array_position(array['mine', 'followed', 'community'], relation), helpful desc, replies desc limit ${Size - 1}`),
		Db.execute<{ id: string; title: string; timing: string; area: string; community: string; at: string; responses: string }>(sql`
			select h.id, h.title, h.timing, h.area, k.name as community, h.created_at as at, (select count(*) from help_responses r where r.help_request_id = h.id and r.withdrawn_at is null and ${NotBlocked(Person.Id, sql`r.user_id`)}) as responses
			from help_requests h join communities k on k.id = h.community_id
			where h.community_id = any(${In}) and h.direction = 'request' and h.status in ('open', 'responses') and h.created_at between ${new Date(Now.getTime() - 14 * 86_400_000)} and ${Now} and h.removed_at is null and h.deleted_at is null and h.author_id <> ${Person.Id}
				and ${Welcome(sql`h.author_id`)} and not exists (select 1 from help_responses r where r.help_request_id = h.id and r.user_id = ${Person.Id})
			order by responses, h.created_at desc limit ${Size - 1}`),
		Db.execute<{ id: string; title: string; type: string; price_cents: number | null; currency: string; area: string; media_id: string | null }>(sql`
			select l.id, l.title, l.type, l.price_cents, l.currency, l.area, (select m.media_id from listing_media m where m.listing_id = l.id order by m.position limit 1) as media_id
			from listings l
			where l.community_id = any(${In}) and l.type in ('sale', 'free', 'borrow') and l.status = 'available' and l.expires_at > ${Now} and l.created_at between ${Since} and ${Now} and l.removed_at is null and l.deleted_at is null and l.seller_id <> ${Person.Id}
				and ${Welcome(sql`l.seller_id`)} and (${WantsEverything} or l.category = any(${TextList(Categories)}))
			order by l.category = any(${TextList(Categories)}) desc, l.type = 'free' desc, l.created_at desc limit ${Period === "daily" ? 3 : 6}`),
		Db.execute<{ id: string; title: string; status: keyof typeof IssueStatuses; note: string }>(sql`
			select * from (select distinct on (i.id) i.id, i.title, u.status, u.note, u.created_at from issues i join issue_updates u on u.issue_id = i.id
			where i.community_id = any(${In}) and i.removed_at is null and u.status <> 'submitted' and u.created_at between ${Since} and ${Now} order by i.id, u.created_at desc) latest order by status = 'resolved' desc, created_at desc limit 3`),
		Db.execute<{ id: string; question: string; label: string; votes: string; total: string }>(sql`
			select p.id, q.question, best.label, best.votes, (select count(distinct v.user_id) from poll_votes v where v.poll_id = q.id) as total
			from polls q join posts p on p.poll_id = q.id
			join lateral (select o.label, (select count(*) from poll_votes v where v.option_id = o.id) as votes from poll_options o where o.poll_id = q.id order by votes desc, o.position limit 1) best on best.votes > 0
			where ${LivePost} and q.closes_at between ${Since} and ${Now} order by q.closes_at desc limit 2`),
		Db.execute<{ id: string; title: string; kind: string }>(sql`
			select p.id, i.title, i.kind from lost_items i join posts p on p.lost_item_id = i.id where ${LivePost} and i.resolved_at between ${Since} and ${Now} and ${Welcome(sql`i.author_id`)} order by i.resolved_at desc limit 2`),
		Db.execute<{ id: string; title: string; starts_at: string }>(sql`
			select e.id, e.title, e.starts_at from events e join event_attendees a on a.event_id = e.id and a.user_id = ${Person.Id} and a.status in ('going', 'maybe', 'waitlist')
			where e.cancelled_at between ${Since} and ${Now} and e.starts_at > ${Now} and e.removed_at is null order by e.starts_at limit 3`),
		Db.execute<{ total: string }>(sql`select count(distinct m.user_id) as total from memberships m where m.community_id = any(${In}) and m.status = 'active' and m.created_at between ${Since} and ${Now} and m.user_id <> ${Person.Id} and ${NotBlocked(Person.Id, sql`m.user_id`)}`),
	]);
	const Changes: DigestChange[] = [
		...Cancelled.rows.map((Row): DigestChange => ({ Kind: "event", Title: Row.title, Template: "Cancelled", Params: {}, Href: `/events/${Row.id}` })),
		...Issues.rows.map((Row): DigestChange => ({ Kind: "issue", Title: Row.title, Template: IssueStatuses[Row.status], Params: {}, Href: `/issues/${Row.id}` })),
		...Lost.rows.map((Row): DigestChange => ({ Kind: "lost", Title: Row.title, Template: "Good news: resolved", Params: {}, Href: `/p/${Row.id}` })),
		...Polls.rows.map((Row): DigestChange => ({ Kind: "poll", Title: Row.question, Template: "Neighbors chose: {option} ({votes} of {total})", Params: { option: Row.label, votes: Row.votes, total: Row.total }, Href: `/p/${Row.id}` })),
	];
	const Digest = {
		Period,
		Since,
		CommunityNames: Mine.map((Row) => Row.Name),
		Announcements: Announcements.rows.map((Row) => ({ Id: Row.id, Title: Row.title || Clip(Row.body, 80), Excerpt: Row.title ? Clip(Row.body, 180) : "", Priority: Row.priority, IsOfficial: Row.is_official, IsSafety: Row.category === "safety", Community: Row.community, At: new Date(Row.at), State: Row.is_confirmed ? ("confirmed" as const) : !Row.is_read ? ("new" as const) : Row.is_done ? ("opened" as const) : ("unconfirmed" as const) })),
		Events: Events.rows.map((Row) => ({ Id: Row.id, Title: Row.title, Venue: Row.venue, StartsAt: new Date(Row.starts_at), Community: Row.community, Status: Row.status, Going: Number(Row.going) })).sort((First, Second) => First.StartsAt.getTime() - Second.StartsAt.getTime()),
		Answers: Answers.rows.map((Row) => ({ Id: Row.id, Title: Row.title || Clip(Row.body, 100), Relation: Row.relation, Replies: Number(Row.replies), Answer: Clip(Row.answer, 200), AnswerBy: Row.answer_by })),
		Help: Help.rows.map((Row) => ({ Id: Row.id, Title: Row.title, Timing: Row.timing, Area: Row.area, Community: Row.community, Responses: Number(Row.responses), At: new Date(Row.at) })),
		Listings: Listings.rows.map((Row) => ({ Id: Row.id, Title: Row.title, Type: Row.type, PriceCents: Row.price_cents, Currency: Row.currency, Area: Row.area, MediaId: Row.media_id })),
		Changes,
		Newcomers: Number(Newcomers.rows[0]!.total),
	};
	return { ...Digest, IsEmpty: [Digest.Announcements, Digest.Events, Digest.Answers, Digest.Help, Digest.Listings, Digest.Changes].every((List) => List.length === 0) };
}

export type Digest = Awaited<ReturnType<typeof BuildDigest>>;

function Clip(Text: string, Length: number) {
	const Flat = Text.replace(/\s+/g, " ").trim();
	return Flat.length <= Length ? Flat : `${Flat.slice(0, Length).replace(/\s+\S*$/, "")}…`;
}

export function ListingPrice(Item: Digest["Listings"][number], T: Translate) {
	return Item.Type === "free" ? T("Free") : Item.Type === "borrow" ? T("To borrow") : Item.PriceCents === null ? T("Price by agreement") : FormatPrice(Item.PriceCents, T.Language, Item.Currency);
}

export function ComposeDigestEmail(Digest: Digest, Person: { Id: string; Name: string }, T: Translate) {
	const Escape = (Value: string) => Value.replace(/[&<>"']/g, (Character) => `&#${Character.charCodeAt(0)};`);
	const Url = (Path: string) => `${Env.APP_URL}${Path}`;
	const Text: string[] = [];
	const Sections: string[] = [];
	const Link = (Href: string, Label: string) => `<a href="${Escape(Url(Href))}" style="color:#1f2421;text-decoration:none;font-weight:600">${Escape(Label)}</a>`;
	const Meta = (Parts: (string | false | null | undefined)[]) => Parts.filter(Boolean).join(" · ");
	const Small = (Value: string) => (Value ? `<div style="color:#5f655f;font-size:13px;line-height:1.45;margin-top:2px">${Escape(Value)}</div>` : "");
	const Row = (Cells: string) => `<tr>${Cells}</tr>`;
	const Cell = "padding:12px 0;border-top:1px solid #e7e2d8;vertical-align:top";
	const Section = (Heading: string, Items: { Href: string; Title: string; Meta?: string; Note?: string; Lead?: string }[]) => {
		if (Items.length === 0) return;
		Text.push("", Heading.toUpperCase(), ...Items.flatMap((Item) => [`- ${Item.Title}`, ...[Item.Meta, Item.Note].filter(Boolean).map((Line) => `  ${Line}`), `  ${Url(Item.Href)}`]));
		Sections.push(`<h2 style="font-size:16px;line-height:1.3;margin:32px 0 10px;color:#1f2421">${Escape(Heading)}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${Items.map((Item) => Row(`${Item.Lead ? `<td width="58" style="${Cell}">${Item.Lead}</td>` : ""}<td style="${Cell}">${Link(Item.Href, Item.Title)}${Small(Item.Meta ?? "")}${Item.Note ? `<div style="margin-top:4px;line-height:1.5">${Escape(Item.Note)}</div>` : ""}</td>`)).join("")}</table>`);
	};
	const Unread = Digest.Announcements.filter((Item) => Item.State === "new" || Item.State === "unconfirmed");
	Section(T("Announcements"), Unread.map((Item) => ({ Href: `/p/${Item.Id}`, Title: Item.Title, Meta: Meta([Item.Priority === "urgent" && T("Urgent"), Item.Priority === "important" && T("Important"), Item.Community]), Note: Item.Excerpt })));
	Section(Digest.Period === "daily" ? T("Coming up") : T("Coming up this week"), Digest.Events.map((Item) => ({
		Href: `/events/${Item.Id}`,
		Title: Item.Title,
		Meta: Meta([FormatDate(Item.StartsAt, T.Language, { weekday: "long", hour: "numeric", minute: "2-digit" }), Item.Venue, Item.Status === "going" && T("You are going"), Item.Status === "maybe" && T("You said maybe")]),
		Lead: `<div style="width:42px;text-align:center;background:#e4efe9;color:#1a5c46;border-radius:8px;padding:5px 0;line-height:1.15"><div style="font-size:18px;font-weight:700">${Escape(FormatDate(Item.StartsAt, "en", { day: "numeric" }))}</div><div style="font-size:11px">${Escape(FormatDate(Item.StartsAt, T.Language, { month: "short" }))}</div></div>`,
	})));
	Section(T("Questions answered"), Digest.Answers.map((Item) => ({ Href: `/p/${Item.Id}`, Title: Item.Title, Meta: Meta([Item.Relation === "mine" && T("You asked"), Item.Relation === "followed" && T("You follow this"), T.Count(Item.Replies, "{n} new reply", "{n} new replies")]), Note: `${Item.AnswerBy}: ${Item.Answer}` })));
	Section(T("Someone could use a hand"), Digest.Help.map((Item) => ({ Href: `/help/${Item.Id}`, Title: Item.Title, Meta: Meta([Item.Timing, Item.Area, Item.Responses === 0 ? T("No replies yet") : T.Count(Item.Responses, "{n} reply", "{n} replies")]) })));
	Section(T("New in the marketplace, picked for you"), Digest.Listings.map((Item) => ({ Href: `/market/${Item.Id}`, Title: Item.Title, Meta: Meta([ListingPrice(Item, T), Item.Area]) })));
	Section(T("What changed"), Digest.Changes.map((Item) => ({ Href: Item.Href, Title: Item.Title, Meta: T(Item.Template, Item.Params) })));
	if (Sections.length === 0) return null;
	const Lead = Unread[0]?.Title ?? Digest.Answers.find((Item) => Item.Relation === "mine")?.Title ?? Digest.Events[0]?.Title ?? Digest.Help[0]?.Title ?? Digest.Listings[0]?.Title ?? Digest.Changes[0]!.Title;
	const Subject = Digest.Period === "daily" ? T("Today nearby: {title}", { title: Clip(Lead, 60) }) : T("Your week nearby: {title}", { title: Clip(Lead, 60) });
	const Greeting = T("Hello {name}, here is what matters near you.", { name: Person.Name.split(" ")[0]! });
	const Newcomers = Digest.Newcomers > 0 && Digest.Period === "weekly" ? T.Count(Digest.Newcomers, "{n} new neighbor joined this week.", "{n} new neighbors joined this week.") : "";
	const Unsubscribe = UnsubscribeUrl(Person.Id, "digest");
	const Reason = Digest.Period === "daily" ? T("You get this summary every morning when there is something to say.") : T("You get this summary on Fridays when there is something to say.");
	const Html = `<!doctype html><html lang="${T.Language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${Escape(Subject)}</title></head><body style="margin:0;background:#faf8f4;color:#1f2421;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55"><div style="display:none;max-height:0;overflow:hidden">${Escape(Clip(Unread[0]?.Excerpt || Greeting, 110))}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td><div style="font-weight:700;color:#1f6b52;font-size:17px">Neighborly</div><h1 style="font-size:22px;line-height:1.3;margin:20px 0 4px">${Escape(Digest.Period === "daily" ? T("Today nearby") : T("Your week nearby"))}</h1><p style="margin:0;color:#5f655f">${Escape(Greeting)}${Newcomers ? ` ${Escape(Newcomers)}` : ""}</p>${Sections.join("")}<p style="margin:32px 0 0"><a href="${Escape(Url(`/notifications/digest?period=${Digest.Period}`))}" style="background:#1f6b52;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;display:inline-block">${Escape(T("Open in Neighborly"))}</a></p><p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #e7e2d8;color:#5f655f;font-size:13px">${Escape(Reason)}<br><a href="${Escape(Url("/settings/notifications"))}" style="color:#5f655f">${Escape(T("Change how often"))}</a> · <a href="${Escape(Unsubscribe)}" style="color:#5f655f">${Escape(T("Stop these emails"))}</a></p></td></tr></table></td></tr></table></body></html>`;
	const Plain = [Greeting, Newcomers, ...Text, "", `${T("Open in Neighborly")}: ${Url(`/notifications/digest?period=${Digest.Period}`)}`, "", Reason, `${T("Stop these emails")}: ${Unsubscribe}`].filter((Line, Position) => Line !== "" || Position > 1).join("\n");
	return { Subject, Html, Text: Plain, UnsubscribeUrl: Unsubscribe, Priority: EmailOrder.digest };
}

export async function SendDigests(Now = new Date()) {
	const Local = sql`(${Now}::timestamptz at time zone 'Europe/Bratislava')`;
	const Daily = sql`((date_trunc('day', ${Local} - interval '7 hours') + interval '7 hours') at time zone 'Europe/Bratislava')`;
	const Weekly = sql`((date_trunc('week', ${Local} - interval '4 days 7 hours') + interval '4 days 7 hours') at time zone 'Europe/Bratislava')`;
	const Until = Date.now() + 45_000;
	const Find = () => Db.execute<{ id: string; name: string; email: string; language: string; interests: string[]; digest: Period }>(sql`
		select u.id, u.name, u.email, p.language, p.interests, p.digest from profiles p join "user" u on u.id = p.user_id
		where u.email_verified and p.onboarded_at is not null and (p.suspended_until is null or p.suspended_until < ${Now}) and p.created_at < ${Now}::timestamptz - interval '12 hours'
			and ((p.digest = 'daily' and coalesce(p.digest_sent_at, '-infinity') < ${Daily} and ${Daily} > ${Now}::timestamptz - interval '6 hours') or (p.digest = 'weekly' and coalesce(p.digest_sent_at, '-infinity') < ${Weekly} and ${Weekly} > ${Now}::timestamptz - interval '1 day'))
		order by u.id limit 200`);
	let Sent = 0;
	for (let Due = await Find(); Due.rows.length > 0 && Date.now() < Until; Due = await Find()) {
		for (const Row of Due.rows) {
			if (Date.now() > Until) break;
			const [Claimed] = await Db.update(Tables.Profiles).set({ DigestSentAt: Now }).where(and(eq(Tables.Profiles.UserId, Row.id), sql`coalesce(${Tables.Profiles.DigestSentAt}, '-infinity') < ${Row.digest === "daily" ? Daily : Weekly}`)).returning({ Id: Tables.Profiles.UserId });
			if (!Claimed) continue;
			const Digest = await BuildDigest({ Id: Row.id, Interests: Row.interests }, Row.digest, Now);
			const Email = Digest.IsEmpty ? null : ComposeDigestEmail(Digest, { Id: Row.id, Name: Row.name }, MakeT(Row.language === "sk" ? "sk" : "en"));
			if (!Email) continue;
			await Db.insert(Tables.EmailOutbox).values({ ToAddress: Row.email, ...Email });
			Sent++;
		}
	}
	return Sent;
}
