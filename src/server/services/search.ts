import "server-only";

import { and, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { ParseQuery, PatternOf, RangeOf, TypesFor, WordPattern, type Parsed, type Term } from "@/features/feed/query";
import { Fold } from "@/features/feed/text";
import { PostHref, type SearchHit, type SearchType } from "@/features/feed/types";
import { Slovak } from "@/i18n/sk";
import { BusinessCategories, EventCategories, HelpCategories, ListingCategories } from "@/lib/catalog";

import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { ListMyCommunities, NotBlocked, ReachesEntrance, RequireMember } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

const SearchInput = z.object({
	Text: z.string().default("").transform((Value) => Value.trim().slice(0, 200)),
	Type: z.enum(["posts", "events", "listings", "help", "businesses", "communities", "people", "pages"]).nullable().catch(null).default(null),
	CommunityId: z.uuid().nullable().catch(null).default(null),
	When: z.enum(["today", "tomorrow", "weekend", "week", "past_week", "past_month"]).nullable().catch(null).default(null),
	Page: z.number().int().min(1).max(10).catch(1).default(1),
});
export type SearchInput = z.input<typeof SearchInput>;
export type SearchOutcome = { Parsed: Parsed; Groups: { Type: SearchType; Hits: SearchHit[]; HasMore: boolean; IsLater?: boolean; IsOver?: boolean }[]; IsNear: boolean };

type Row = { id: string; title: string; body: string; meta: string; at: Date | null; ends_at: Date | null; media_id: string | null; image: string | null; category: string; topic: string; price_cents: number | null; link: Record<string, string | null> | null; near: boolean };
type Query = { Terms: Term[]; Intents: Parsed["Intents"]; Range: { From: Date; Until: Date } | null; IsPast: boolean; CommunityIds: string[]; IsScoped: boolean; Limit: number; MaxCents?: number };

const Topics: Partial<Record<SearchType, { Column: SQL; Labels: Record<string, string> }>> = {
	events: { Column: sql`events.category`, Labels: EventCategories },
	listings: { Column: sql`listings.category`, Labels: ListingCategories },
	help: { Column: sql`help_requests.category`, Labels: HelpCategories },
	businesses: { Column: sql`businesses.category`, Labels: BusinessCategories },
};

export function TopicsFor(Type: SearchType, Term: Term) {
	const Pattern = WordPattern(Term);
	return Object.entries(Topics[Type]?.Labels ?? {}).filter(([Name, Label]) => Name !== "other" && Pattern.test(Fold(`${Label} ${Slovak[Label] ?? ""}`))).map(([Name]) => Name);
}

const Sources: Record<Exclude<SearchType, "pages">, { Text: SQL; Title: SQL }> = {
	posts: { Text: sql`posts.search_text`, Title: sql`posts.search_title` },
	events: { Text: sql`events.search_text`, Title: sql`events.search_title` },
	listings: { Text: sql`listings.search_text`, Title: sql`listings.search_title` },
	help: { Text: sql`help_requests.search_text`, Title: sql`help_requests.search_title` },
	businesses: { Text: sql`businesses.search_text`, Title: sql`businesses.search_title` },
	communities: { Text: sql`communities.search_text`, Title: sql`communities.search_title` },
	people: { Text: sql`fold("user".name)`, Title: sql`fold("user".name)` },
};

function Statement(Type: Exclude<SearchType, "pages">, Actor: Viewer, Query: Query, Match: SQL, IsNear: boolean, IsRecent = false) {
	const { Range, IsPast, CommunityIds } = Query;
	const Scope = sql`${sql.param(CommunityIds)}::uuid[]`;
	const Created = (Column: SQL) => (Range && IsPast ? sql`and ${Column} between ${Range.From} and ${Range.Until}` : sql``);
	const Near = sql`${IsNear} as near`;
	if (Type === "posts") {
		const Kinds = Query.Terms.length > 0 ? sql`` : Query.Intents.includes("lost") ? sql`and posts.category = 'lost_found'` : Query.Intents.includes("issue") ? sql`and posts.category = 'issue'` : Query.Intents.includes("recommend") ? sql`and posts.category = 'recommendation'` : sql``;
		const Readable = sql`posts.removed_at is null and posts.deleted_at is null and posts.publish_at <= now() and posts.event_id is null and posts.listing_id is null and posts.help_request_id is null and ${ReachesEntrance(Actor.Id)} and (posts.is_official or ${NotBlocked(Actor.Id, sql`posts.author_id`)}) ${Kinds} ${Created(sql`posts.publish_at`)}`;
		const Hits = IsRecent
			? sql`select posts.id, posts.publish_at from unnest(${Scope}) as scope(id) cross join lateral (select posts.id, posts.publish_at, posts.search_text, posts.search_title from posts where posts.community_id = scope.id and ${Readable} order by posts.publish_at desc nulls last limit 1500) as posts where ${Match}`
			: sql`select posts.id, posts.publish_at from posts where posts.community_id = any(${Scope}) and ${Match} and ${Readable}`;
		return sql`with hits as materialized (${Hits}), picked as (select id from hits order by publish_at desc limit ${Query.Limit})
			select posts.id, posts.title, left(posts.body, 600) as body, communities.name as meta, posts.publish_at as at, null::timestamptz as ends_at, null::uuid as media_id, null as image, posts.category::text as category, '' as topic, null::int as price_cents, json_build_object('IssueId', posts.issue_id, 'LostItemId', posts.lost_item_id) as link, ${Near}
			from picked join posts on posts.id = picked.id join communities on communities.id = posts.community_id
			order by posts.publish_at desc`;
	}
	if (Type === "events") {
		const Dates = !Range ? sql`and events.ends_at > now() - interval '30 days'` : IsPast ? Created(sql`events.starts_at`) : sql`and events.starts_at < ${Range.Until} and events.ends_at > ${Range.From}`;
		return sql`select events.id, events.title, left(events.description, 400) as body, concat_ws(' · ', nullif(events.venue, ''), communities.name) as meta, events.starts_at as at, events.ends_at, events.cover_id as media_id, null as image, events.category, events.category as topic, null::int as price_cents, json_build_object('SeriesId', events.series_id) as link, ${Near}
			from events join communities on communities.id = events.community_id
			where (events.community_id = any(${Scope}) or (events.visibility = 'public' and communities.deleted_at is null and ${!Query.IsScoped})) and events.removed_at is null and events.cancelled_at is null and ${NotBlocked(Actor.Id, sql`events.organizer_id`)} ${Dates} and ${Match}
			order by events.ends_at < now(), events.starts_at limit ${Query.Limit}`;
	}
	if (Type === "listings") {
		const Kinds = Query.Intents.includes("borrow") ? sql`and listings.type = 'borrow'` : Query.Intents.includes("free") ? sql`and listings.type = 'free'` : Query.Intents.includes("buy") ? sql`and listings.type in ('sale', 'free')` : sql``;
		const Price = Query.MaxCents === undefined ? sql`` : sql`and listings.type <> 'wanted' and (listings.type = 'free' or listings.price_cents <= ${Query.MaxCents})`;
		return sql`select listings.id, listings.title, left(listings.description, 400) as body, communities.name as meta, listings.created_at as at, null::timestamptz as ends_at, (select media_id from listing_media where listing_id = listings.id order by position limit 1) as media_id, null as image, listings.type::text as category, listings.category as topic, listings.price_cents, null::json as link, ${Near}
			from listings join communities on communities.id = listings.community_id
			where listings.community_id = any(${Scope}) and listings.removed_at is null and listings.deleted_at is null and listings.status in ('available', 'reserved') and listings.expires_at > now() and ${NotBlocked(Actor.Id, sql`listings.seller_id`)} ${Kinds} ${Price} ${Created(sql`listings.created_at`)} and ${Match}
			order by listings.created_at desc limit ${Query.Limit}`;
	}
	if (Type === "help") {
		return sql`select help_requests.id, help_requests.title, left(help_requests.description, 400) as body, communities.name as meta, help_requests.created_at as at, null::timestamptz as ends_at, null::uuid as media_id, null as image, help_requests.category, help_requests.category as topic, null::int as price_cents, null::json as link, ${Near}
			from help_requests join communities on communities.id = help_requests.community_id
			where help_requests.community_id = any(${Scope}) and help_requests.removed_at is null and help_requests.deleted_at is null and help_requests.status in ('open', 'responses', 'in_progress') and ${NotBlocked(Actor.Id, sql`help_requests.author_id`)} ${Query.Terms.length === 0 && Query.Intents.includes("borrow") ? sql`and help_requests.category = 'borrowing'` : sql``} ${Created(sql`help_requests.created_at`)} and ${Match}
			order by help_requests.created_at desc limit ${Query.Limit}`;
	}
	if (Type === "businesses") {
		return sql`select businesses.id, businesses.name as title, left(businesses.description, 400) as body, coalesce(nullif(businesses.address, ''), businesses.service_area) as meta, null::timestamptz as at, null::timestamptz as ends_at, businesses.logo_id as media_id, null as image, businesses.category, businesses.category as topic, null::int as price_cents, json_build_object('Slug', businesses.slug) as link, ${Near}
			from businesses where businesses.removed_at is null and ${Match}
			order by businesses.verified_at is null, businesses.rating_count desc, businesses.name limit ${Query.Limit}`;
	}
	if (Type === "communities") {
		return sql`select communities.id, communities.name as title, left(communities.description, 400) as body, coalesce(places.name, '') as meta, null::timestamptz as at, null::timestamptz as ends_at, communities.logo_id as media_id, null as image, communities.kind::text as category, '' as topic, null::int as price_cents, json_build_object('Slug', communities.slug) as link, ${Near}
			from communities left join places on places.id = communities.place_id
			where communities.deleted_at is null and (communities.privacy = 'public' or communities.id = any(${Scope})) and ${Match}
			order by communities.verified_at is null, communities.name limit ${Query.Limit}`;
	}
	return sql`select "user".id, "user".name as title, '' as body, (select string_agg(communities.name, ', ' order by communities.name) from memberships shared join communities on communities.id = shared.community_id where shared.user_id = "user".id and shared.status = 'active' and shared.community_id = any(${Scope})) as meta, null::timestamptz as at, null::timestamptz as ends_at, null::uuid as media_id, "user".image, '' as category, '' as topic, null::int as price_cents, null::json as link, ${Near}
		from "user"
		where "user".id <> ${Actor.Id} and exists (select 1 from memberships where memberships.user_id = "user".id and memberships.status = 'active' and memberships.community_id = any(${Scope})) and ${NotBlocked(Actor.Id, sql`"user".id`)} and ${Match}
		order by "user".name limit ${Query.Limit}`;
}

function HrefOf(Type: SearchType, Found: Row) {
	if (Type === "events") return `/events/${Found.id}`;
	if (Type === "listings") return `/market/${Found.id}`;
	if (Type === "help") return `/help/${Found.id}`;
	if (Type === "businesses") return `/directory/${Found.link!.Slug}`;
	if (Type === "communities") return `/c/${Found.link!.Slug}`;
	if (Type === "people") return `/u/${Found.id}`;
	return PostHref({ Id: Found.id, ...Found.link });
}

function ToHit(Type: SearchType, Found: Row, Query: Query): SearchHit {
	const Title = Fold(Found.title);
	const Text = Fold(Found.body);
	const Matched: string[] = [];
	let Score = 0;
	let IsInTitle = false;
	let IsInTopic = false;
	for (const Term of Query.Terms) {
		const Pattern = WordPattern(Term);
		const InTitle = Title.match(Pattern);
		const InText = InTitle ? null : Text.match(Pattern);
		if (InTitle) IsInTitle = true;
		const Word = (InTitle ?? InText)?.[0];
		const IsRepeated = Word !== undefined && Matched.includes(Word);
		if (Word !== undefined && !IsRepeated) Matched.push(Word);
		const IsExact = (InTitle ?? InText)?.[0] === Term.Text;
		const InTopic = TopicsFor(Type, Term).includes(Found.topic);
		if (InTopic) IsInTopic = true;
		Score += IsRepeated ? 0 : InTitle ? 10 : InTopic && (Type === "events" || Type === "businesses") ? 8 : InText ? 5 : InTopic ? 4 : Found.near ? 2 : 0;
		if (IsExact) Score += 2;
	}
	const Days = Found.at ? Math.abs(Date.now() - Found.at.getTime()) / 86_400_000 : 60;
	Score += 4 * 0.5 ** (Days / 45);
	const Snippet = SnippetOf(Found.body, Matched[0]);
	return { Type, Id: Found.id, Title: Found.title, Text: Snippet, Meta: Found.meta ?? "", Href: HrefOf(Type, Found), At: Found.at, EndsAt: Found.ends_at, MediaId: Found.media_id, Image: Found.image, Category: Found.category, Topic: Found.topic, PriceCents: Found.price_cents, MatchedIn: Matched.length === 0 ? (IsInTopic ? "topic" : Query.Terms.length > 0 ? "text" : Query.Range ? "date" : "kind") : IsInTitle ? "title" : "text", Matched, IsNear: Found.near && Matched.length === 0 && !IsInTopic, Score };
}

function SnippetOf(Body: string, Word: string | undefined) {
	const Flat = Body.replace(/\s+/g, " ");
	const Position = Word ? Fold(Flat).indexOf(Word) : -1;
	if (Position < 90) return Flat.length > 180 ? `${Flat.slice(0, 180).trimEnd()}…` : Flat;
	const Start = Flat.indexOf(" ", Position - 60) + 1;
	return `…${Flat.slice(Start, Start + 180).trimEnd()}${Flat.length > Start + 180 ? "…" : ""}`;
}

function OncePerSeries(Hits: SearchHit[], Rows: Row[]) {
	const First = new Map<string, SearchHit>();
	return Hits.filter((Hit, Position) => {
		const SeriesId = Rows[Position]!.link?.SeriesId;
		if (!SeriesId) return true;
		const Known = First.get(SeriesId);
		if (!Known) First.set(SeriesId, Hit);
		else if (Hit.EndsAt! > new Date()) Known.MoreDates = (Known.MoreDates ?? 0) + 1;
		return !Known;
	});
}

async function FindPages(Connection: Transaction, Actor: Viewer, Query: Query): Promise<SearchHit[]> {
	if (Query.CommunityIds.length === 0 || Query.Terms.length === 0) return [];
	const { Communities, Facilities } = Tables;
	const Places = await Connection.select({ Name: Communities.Name, Slug: Communities.Slug, Shortcuts: Communities.Shortcuts, Rules: Communities.Rules, Id: Communities.Id }).from(Communities).where(inArray(Communities.Id, Query.CommunityIds));
	const Spaces = await Connection.select({ Id: Facilities.Id, Name: Facilities.Name, Description: Facilities.Description, CommunityId: Facilities.CommunityId }).from(Facilities).where(and(inArray(Facilities.CommunityId, Query.CommunityIds), isNull(Facilities.ArchivedAt)));
	const Known = (Key: string) => ({ Title: Actor.Language === "sk" ? (Slovak[Key] ?? Key) : Key, Other: `${Key} ${Slovak[Key] ?? ""}` });
	const Pages = Places.flatMap((Place) => {
		const Mine = Spaces.filter((Space) => Space.CommunityId === Place.Id);
		const Root = `/c/${Place.Slug}`;
		return [
			...Place.Shortcuts.filter((Item) => /^(https?:\/\/|\/(?!\/))/i.test(Item.Url)).map((Item) => ({ Kind: "shortcut", Title: Item.Label, Text: "", Other: "", Href: Item.Url })),
			...Place.Rules.split("\n").map((Line) => Line.trim()).filter(Boolean).map((Line) => ({ Kind: "rule", ...Known("Rules"), Text: Line, Href: `${Root}/about` })),
			...Mine.map((Space) => ({ Kind: "space", Title: Space.Name, Text: Space.Description, Other: "", Href: `/facilities/${Space.Id}` })),
			...(Mine.length > 0 ? [{ Kind: "page", ...Known("Shared spaces"), Text: "", Href: "/facilities" }] : []),
			...[["Notice board", "/notices"], ["Members", "/members"], ["About and rules", "/about"]].map(([Key, Path]) => ({ Kind: "page", ...Known(Key!), Text: "", Href: `${Root}${Path}` })),
		].map((Page) => ({ ...Page, Meta: Place.Name }));
	});
	return Pages.flatMap((Page, Position) => {
		const [Title, Text, Other] = [Fold(Page.Title), Fold(Page.Text), Fold(Page.Other)];
		const Found = Query.Terms.map((Term) => {
			const Pattern = WordPattern(Term);
			return { InTitle: Title.match(Pattern)?.[0], InText: Text.match(Pattern)?.[0], IsKnown: Pattern.test(Other) };
		});
		const Total = Found.filter((Item) => Item.InTitle || Item.InText || Item.IsKnown).length;
		const IsRule = Page.Kind === "rule";
		if (Total * 2 < Query.Terms.length || Total === 0 || (IsRule && !Found.some((Item) => Item.InText))) return [];
		const Matched = [...new Set(Found.flatMap((Item) => (IsRule ? (Item.InText ?? []) : (Item.InTitle ?? Item.InText ?? []))))];
		const Score = Found.reduce((Sum, Item) => Sum + (Item.InTitle ? 10 : Item.InText ? 5 : Item.IsKnown ? 8 : 0), 0);
		return [{ Type: "pages" as const, Id: `${Page.Kind}-${Position}`, Title: Page.Title, Text: SnippetOf(Page.Text, Matched[0]), Meta: Page.Meta, Href: Page.Href, At: null, EndsAt: null, MediaId: null, Image: null, Category: Page.Kind, Topic: "", PriceCents: null, MatchedIn: Matched.length === 0 ? ("kind" as const) : Found.some((Item) => Item.InTitle) && !IsRule ? ("title" as const) : ("text" as const), Matched, IsNear: false, Score }];
	});
}

const Waiting: (() => void)[] = [];
let Running = 0;

async function InTurn<Result>(Work: () => Promise<Result>) {
	if (Running >= 6) await new Promise<void>((Resolve) => Waiting.push(Resolve));
	else Running++;
	try {
		return await Work();
	} finally {
		const Next = Waiting.shift();
		if (Next) Next();
		else Running--;
	}
}

const HasShortStem = (Term: Term) => Term.Stems.some((Stem) => Stem.length < 3);

async function FindRows(Connection: Transaction, Type: Exclude<SearchType, "pages">, Actor: Viewer, Query: Query) {
	const Source = Sources[Type].Text;
	const Read = async (Match: SQL, IsNear: boolean, IsRecent: boolean) => (await Connection.execute<Row>(Statement(Type, Actor, Query, Match, IsNear, IsRecent))).rows.map((Found) => ({ ...Found, at: Found.at ? new Date(Found.at) : null, ends_at: Found.ends_at ? new Date(Found.ends_at) : null }));
	const Within = async (Milliseconds: number, Work: () => ReturnType<typeof Read>) => {
		await Connection.execute(sql`savepoint attempt`);
		try {
			await Connection.execute(sql`select set_config('statement_timeout', ${String(Milliseconds)}, true)`);
			return await Work();
		} catch (Caught) {
			if (((Caught as { cause?: { code?: string } }).cause ?? {}).code !== "57014") throw Caught;
			await Connection.execute(sql`rollback to savepoint attempt`);
			return null;
		} finally {
			await Connection.execute(sql`select set_config('statement_timeout', '4000', true)`);
		}
	};
	const Run = async (Match: SQL, IsNear = false) => {
		if (Type !== "posts") return Read(Match, IsNear, false);
		const All = await Within(500, () => Read(Match, IsNear, false));
		return All ?? (await Within(1500, () => Read(Match, IsNear, true))) ?? [];
	};
	if (Query.Terms.length === 0) return Read(sql`true`, false, Type === "posts");
	const Matches = PatternOf(Query.Terms).map((Pattern, Position) => {
		const Names = TopicsFor(Type, Query.Terms[Position]!);
		const Text = HasShortStem(Query.Terms[Position]!) ? sql`(${Source} || '')` : Source;
		return Names.length === 0 ? sql`(${Text} ~ ${Pattern})` : sql`(${Text} ~ ${Pattern} or ${Topics[Type]!.Column} = any(${sql.param(Names)}::text[]))`;
	});
	const Found = await Run(sql.join(Matches, sql` and `));
	const Add = (More: typeof Found) => Found.push(...More.filter((Item) => !Found.some((Known) => Known.id === Item.id)));
	if (Found.length < 6 && Matches.length > 1) {
		const Any = sql`(${sql.join(Matches, sql` or `)})`;
		Add(await Run(Matches.length < 4 ? Any : sql`${Any} and ${sql.join(Matches.map((Match) => sql`${Match}::int`), sql` + `)} >= 2`));
	}
	if (Found.length < 3) {
		const Near = Query.Terms.flatMap((Term) => [
			...(Term.Text.length >= 4 ? [sql`${Sources[Type].Title} %> ${Term.Text}`] : []),
			...(Term.Guesses ? [sql`${Source} ~ ${PatternOf([{ Text: "", Stems: Term.Guesses }])[0]}`] : []),
		]);
		if (Near.length > 0) Add(await Run(sql`(${sql.join(Near, sql` or `)})`, true));
	}
	return Found;
}

export async function SearchEverything(Actor: Viewer, Raw: SearchInput): Promise<SearchOutcome> {
	const Input = SearchInput.parse(Raw);
	const Parsed = ParseQuery(Input.Text);
	const Mine = (await ListMyCommunities(Actor.Id)).map((Community) => Community.Id);
	if (Input.CommunityId && !Mine.includes(Input.CommunityId)) throw new AppError("This is only available to members of the community.", "forbidden");
	const Moment = Input.When ?? Parsed.When;
	const IsPast = Moment === "past_week" || Moment === "past_month";
	const HasSubject = Parsed.Terms.length > 0 || Parsed.Intents.length > 0 || Moment !== null || Parsed.MaxCents !== undefined;
	if (!HasSubject && !Input.Type) return { Parsed, Groups: [], IsNear: false };
	await RateLimit(`search:${Actor.Id}`, 240, 600);
	const Dated: SearchType[] = IsPast ? ["posts", "events", "listings", "help"] : ["events"];
	const Suggested = Parsed.Terms.length === 0 && Parsed.Intents.length === 0 && Parsed.MaxCents === undefined && Moment !== null ? Dated : TypesFor(Parsed);
	const Types = Input.Type ? [Input.Type] : Suggested.filter((Type) => (Input.CommunityId ? !["businesses", "communities"].includes(Type) : true)).filter((Type) => (Input.When ? Dated.includes(Type) : true));
	const PerType = Input.Type ? 20 : 4;
	const Query: Query = { Terms: Parsed.Terms, Intents: Parsed.Intents, Range: Moment ? RangeOf(Moment) : null, IsPast, CommunityIds: Input.CommunityId ? [Input.CommunityId] : Mine, IsScoped: Input.CommunityId !== null, Limit: Input.Type ? 200 : 40, MaxCents: Parsed.MaxCents };
	const Groups = await Promise.all(Types.map(async (Type) => {
		const Read = async (Wanted: Query) => {
			if (Type === "pages") return Wanted.Terms.length === 0 ? [] : InTurn(() => Db.transaction((Connection) => FindPages(Connection, Actor, Wanted), { accessMode: "read only" }));
			const Rows = await InTurn(() => Db.transaction(async (Connection) => {
			await Connection.execute(sql`select set_config('pg_trgm.word_similarity_threshold', '0.5', true), set_config('statement_timeout', '4000', true)`);
			return FindRows(Connection, Type, Actor, Wanted);
		}, { accessMode: "read only" }));
			const Hits = Rows.map((Found) => ToHit(Type, Found, Wanted));
			return Type === "events" ? OncePerSeries(Hits, Rows) : Hits;
		};
		const Hits = await Read(Query);
		if (Type === "events" && Query.Range && !IsPast && !Hits.some((Hit) => !Hit.IsNear)) {
			const Later = (await Read({ ...Query, Range: { From: Query.Range.Until, Until: new Date(Date.now() + 366 * 86_400_000) } })).filter((Hit) => !Hit.IsNear).slice(0, 3);
			if (Later.length > 0) return { Type, IsLater: true, Hits: Later, HasMore: false, Best: 0 };
		}
		if (Type === "listings" && Query.MaxCents !== undefined && !Hits.some((Hit) => !Hit.IsNear)) {
			const Over = (await Read({ ...Query, MaxCents: undefined })).filter((Hit) => !Hit.IsNear && Hit.Category !== "wanted" && Hit.PriceCents !== null).sort((First, Second) => First.PriceCents! - Second.PriceCents!).slice(0, 3);
			if (Over.length > 0) return { Type, IsLater: false, IsOver: true, Hits: Over, HasMore: false, Best: 0 };
		}
		if (Parsed.Terms.length > 0) Hits.sort((First, Second) => Second.Score - First.Score);
		const From = Input.Type ? (Input.Page - 1) * PerType : 0;
		return { Type, IsLater: false, Hits: Hits.slice(From, From + PerType), HasMore: Hits.length > From + PerType, Best: Hits[0]?.Score ?? 0 };
	}));
	const Leading = new Set(TypesFor(Parsed).slice(0, Parsed.Intents.length > 0 || Parsed.When ? 1 : 0));
	const HasExact = Groups.some((Group) => Group.Hits.some((Hit) => !Hit.IsNear));
	const Shown = Groups.map((Group) => (HasExact ? { ...Group, Hits: Group.Hits.filter((Hit) => !Hit.IsNear) } : Group)).filter((Group) => Group.Hits.length > 0 || Input.Type).sort((First, Second) => Number(Leading.has(Second.Type)) - Number(Leading.has(First.Type)) || Second.Best - First.Best);
	return { Parsed, Groups: Shown.map(({ Best: _Unused, ...Group }) => Group), IsNear: Shown.length > 0 && Shown.every((Group) => Group.Hits.every((Hit) => Hit.IsNear)) };
}

export async function FindSimilar(Actor: Viewer, Raw: { CommunityId: string; Kind: "question" | "issue"; Text: string }) {
	const Input = z.object({ CommunityId: z.uuid(), Kind: z.enum(["question", "issue"]), Text: z.string().trim().max(2000) }).parse(Raw);
	await RequireMember(Actor, Input.CommunityId);
	const Plain = Fold(Input.Text).slice(0, 300);
	if (Plain.length < 8) return [];
	await RateLimit(`similar:${Actor.Id}`, 200, 3600);
	const { Terms } = ParseQuery(Plain);
	const Patterns = PatternOf(Terms);
	const Shared = Patterns.length > 0 ? sql`(${sql.join(Patterns.map((Pattern) => sql`(posts.search_text ~ ${Pattern})::int`), sql` + `)})::float / ${Patterns.length}` : sql`0::float`;
	const Rows = await Db.execute<{ id: string; title: string; comments: number; at: string; status: string | null; score: number; issue_id: string | null }>(sql`
		select * from (
			select posts.id, coalesce(nullif(posts.title, ''), left(posts.body, 120)) as title, (select count(*)::int from comments where comments.post_id = posts.id and comments.parent_id is null and comments.deleted_at is null and comments.removed_at is null and comments.author_id is distinct from posts.author_id) as comments, posts.publish_at as at, issues.status::text as status, posts.issue_id,
				greatest(similarity(posts.search_title, ${Plain}), 0.8 * word_similarity(posts.search_title, ${Plain}), 0.75 * ${Shared}) as score
			from (
				select posts.id, posts.title, posts.body, posts.author_id, posts.publish_at, posts.issue_id, posts.search_text, posts.search_title from posts
				where posts.community_id = ${Input.CommunityId} and posts.category = ${Input.Kind} and posts.removed_at is null and posts.deleted_at is null and posts.publish_at <= now() and posts.publish_at > now() - interval '1 year' and ${NotBlocked(Actor.Id, sql`posts.author_id`)}
				order by posts.publish_at desc nulls last limit 1000
			) as posts left join issues on issues.id = posts.issue_id
			where (${Input.Kind === "question"} or issues.status not in ('resolved', 'declined'))
		) as candidates where score >= 0.45 order by score desc limit 3`);
	return Rows.rows.map((Found) => ({ Id: Found.id, Title: Found.title, Comments: Found.comments, At: new Date(Found.at), Status: Found.status, Href: PostHref({ Id: Found.id, IssueId: Found.issue_id }) }));
}
