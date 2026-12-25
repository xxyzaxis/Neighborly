import { existsSync } from "node:fs";

import { and, desc, eq, gt, isNotNull, ne } from "drizzle-orm";

import type { NotificationKind } from "@/lib/catalog";
import { Db, Tables } from "@/server/db";

import { Ago, SeedImage, type Context, type PersonKey } from "./context";

type Line = [Who: 0 | 1, Body: string, When: number | string];

function Moment(When: number | string) {
	if (typeof When === "number") return Ago(When);
	const [Days, Hour, Minute] = When.split(/[ :]/).map(Number) as [number, number, number];
	const Result = new Date(Date.now() - Days * 86_400_000);
	Result.setUTCHours(Hour - 1, Minute, 0, 0);
	return Result;
}

export async function Seed(Shared: Context) {
	const { People, Communities, Extras } = Shared;
	const FindListing = async (SellerId: string) => (await Db.select().from(Tables.Listings).where(and(eq(Tables.Listings.SellerId, SellerId), eq(Tables.Listings.Status, "available"))).orderBy(desc(Tables.Listings.CreatedAt)).limit(1))[0];
	const [ZuzanaListing, TomasListing] = [await FindListing(People.zuzana), await FindListing(People.tomas)];
	const [Cleanup] = await Db.select().from(Tables.Events).where(and(eq(Tables.Events.OrganizerId, People.hana), gt(Tables.Events.StartsAt, new Date()))).orderBy(Tables.Events.StartsAt).limit(1);
	const [Cafe] = await Db.select().from(Tables.Businesses).where(eq(Tables.Businesses.OwnerId, People.eva)).limit(1);

	async function Talk(First: string, Second: string, Lines: Line[], Options: { Link?: Partial<typeof Tables.Conversations.$inferInsert>; ReadByFirst?: number; ReadBySecond?: number; IsRequest?: boolean } = {}) {
		const [Room] = await Db.insert(Tables.Conversations).values({ PairKey: [...[First, Second].sort(), ...Object.entries(Options.Link ?? {}).flatMap(([Name, Id]) => (Id ? [Name, String(Id)] : []))].join(":"), ...Options.Link, LastMessageAt: Moment(Lines.at(-1)![2]), CreatedAt: Moment(Lines[0]![2]) }).returning();
		await Db.insert(Tables.ConversationMembers).values([
			{ ConversationId: Room!.Id, UserId: First, LastReadAt: Moment(Lines[(Options.ReadByFirst ?? Lines.length) - 1]![2]) },
			{ ConversationId: Room!.Id, UserId: Second, LastReadAt: Options.IsRequest ? null : Moment(Lines[(Options.ReadBySecond ?? Lines.length) - 1]![2]), State: Options.IsRequest ? "request" : "accepted" },
		]);
		await Db.insert(Tables.Messages).values(Lines.map(([Who, Body, When]) => ({ ConversationId: Room!.Id, SenderId: Who === 0 ? First : Second, Body, CreatedAt: Moment(When) })));
		return Room!.Id;
	}

	await Talk(People.martin, People.zuzana, [
		[0, ZuzanaListing ? `Hi Zuzana, is "${ZuzanaListing.Title}" still available?` : "Hi Zuzana, did you find a home for the kids' things?", "2 18:20"],
		[1, "Hello Martin, yes it is. Nobody has been to see it yet.", "2 18:41"],
		[0, "Great. I could come by after work, any day this week.", "2 18:44"],
		[1, "Tomorrow after five would suit us. The kids are at swimming, so it will even be quiet.", 3.2],
		[1, "I will leave it by the bikes in the courtyard so you can take a proper look.", 3.1],
	], { Link: { ListingId: ZuzanaListing?.Id }, ReadByFirst: 3 });

	const Repairs: Line[] = [
		[0, "Hi Tomáš, someone said you fix bikes. Mine skips gears going uphill.", "14 17:05"],
		[1, "Hey. Usually it is the cable. Does it skip in one gear or in all of them?", "14 17:32"],
		[0, "Mostly the two smallest ones.", "14 17:40"],
		[1, "Then it is the cable or a bent hanger. Both are quick. Bring it on Saturday?", "14 17:52"],
		[0, "Saturday works. Morning?", "14 17:53"],
		[1, "Ten in the bike room. I will have the stand out.", "14 18:10"],
		[0, "On my way down.", "12 9:58"],
		[0, "Rode it to work today and it shifts like new. What do I owe you?", "10 8:47"],
		[1, "Nothing. Bring coffee next time.", "10 9:15"],
		[0, "Deal. By the way, are you running on Tuesday?", "4 12:20"],
		[1, "Yes, the easy five. Adam says the lights on the embankment are fixed, so we go that way.", "4 12:51"],
		[0, "I will join, but slowly.", "4 12:55"],
		[1, "Everybody says that. See you by the tram stop.", "4 13:02"],
		[1, "Do you still have my hex keys?", "2 19:30"],
		[0, "I do. They are on my kitchen table, looking at me.", "2 19:44"],
		[1, "No rush, I need them for the weekend.", "2 19:45"],
	];
	const BikeTalk = await Talk(People.martin, People.tomas, Repairs, { Link: { ListingId: TomasListing?.Id }, ReadBySecond: 16 });
	if (existsSync("scripts/seed/images/bike.jpg")) {
		const MediaId = await SeedImage("bike.jpg", People.martin, "community", Communities.district);
		await Db.update(Tables.Media).set({ Scope: "conversation", ScopeId: BikeTalk }).where(eq(Tables.Media.Id, MediaId));
		await Db.insert(Tables.Messages).values({ ConversationId: BikeTalk, SenderId: People.martin, MediaId, CreatedAt: Moment("14 17:41") });
	}

	await Talk(People.lucia, People.martin, [
		[0, "Welcome to Lipová 12, Martin. Your name is on the mailbox and the cellar key is with Jozef on the first floor.", "29 16:10"],
		[1, "Thank you, that was quick. Is there anything I should know about recycling?", "29 16:32"],
		[0, "Paper goes out on Wednesdays, glass is by the park. The rest is on the notice pinned in the building.", "29 16:40"],
		[1, "Found it. One more thing: can I drill on Saturday morning?", "3 11:15"],
		[0, "From nine until noon is fine. A short note to the neighbors helps.", "3 11:48"],
		[1, "Will do. Thanks.", "3 11:50"],
	]);

	await Talk(People.katarina, People.martin, [
		[0, "Hi Martin, Bruno liked you on Sunday. Could you walk him on Thursday evening? I am working late.", 8],
		[1, "Happy to. Same route as last time?", 7.6],
		[0, "Yes, once around the park. He will pretend he has never been fed. Do not believe him.", 1.4],
	], { ReadBySecond: 2 });

	await Talk(Extras[45]!, People.martin, [[0, "Hello, I am moving into the building across the yard next month. Could I ask you a few things about parking and the internet connection there?", 5]], { IsRequest: true });

	await Talk(People.jozef, People.eva, [
		[0, "Dobrý deň, pani Evička. Ten mlynček už melie, bola to len zaseknutá pružina.", "3 14:05"],
		[1, "Pán Baláž, vy ste zlatý človek. Môžem sa zajtra zastaviť?", "3 14:30"],
		[0, "Kedykoľvek po obede. Budem v dielni v suteréne.", "3 14:34"],
		[1, "Prinesiem vám za to kávu, čerstvo praženú.", 6],
	], { Link: { BusinessId: Cafe?.Id }, ReadByFirst: 3 });

	await Talk(People.nina, People.zuzana, [
		[1, "Nina, do you still have a free hour for math on Thursdays?", "5 15:12"],
		[0, "I do, from four. Which grade is it?", "5 16:01"],
		[1, "Fourth. Fractions are winning at the moment.", "5 16:09"],
		[0, "We will turn that around. See you on Thursday.", "5 16:20"],
	]);

	await Talk(People.adam, People.hana, [
		[0, "Hana, the runners can take the stretch along the stream at the cleanup. About eight people.", "2 20:10"],
		[1, "Wonderful. I will put gloves and bags aside for you.", "2 20:36"],
		[0, "Do we need our own rakes?", 9],
	], { Link: { EventId: Cleanup?.Id }, ReadBySecond: 2 });

	await Talk(People.milan, People.lucia, [
		[1, "Milan, the light on the third floor flickers again. Could you look at it?", "2 17:15"],
		[0, "It is the starter. I will replace it tomorrow evening, ten minutes.", "2 17:58"],
		[1, "Thank you. Please send the invoice to the building, as usual.", "2 18:03"],
		[0, "Done. I also tightened the switch by the elevator.", 2.5],
	], { ReadBySecond: 3 });

	const Residents: PersonKey[] = ["martin", "lucia", "jozef", "zuzana", "hana", "katarina"];
	const Names = Object.fromEntries((await Db.select({ Id: Tables.user.id, Name: Tables.user.name }).from(Tables.user)).map((Row) => [Row.Id, Row.Name]));
	const Titles = Object.fromEntries((await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name }).from(Tables.Communities)).map((Row) => [Row.Id, Row.Name]));
	const Upcoming = await Db.select().from(Tables.Events).where(and(gt(Tables.Events.StartsAt, new Date()), isNotNull(Tables.Events.OrganizerId))).orderBy(Tables.Events.StartsAt).limit(3);
	const Official = await Db.select().from(Tables.Posts).where(and(eq(Tables.Posts.IsOfficial, true), ne(Tables.Posts.Title, ""))).orderBy(desc(Tables.Posts.PublishAt)).limit(3);
	for (const Key of Residents) {
		const UserId = People[Key];
		const Mine = (await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, UserId), eq(Tables.Memberships.Status, "active")))).map((Row) => Row.CommunityId);
		const Rows: { Kind: NotificationKind; Template: string; Params: Record<string, string>; Href: string; Hours: number; IsRead?: boolean; ActorId?: string; CommunityId?: string; Priority?: "normal" | "important" | "urgent" }[] = [];
		for (const [Position, Post] of Official.filter((Item) => Mine.includes(Item.CommunityId) && Item.AuthorId !== UserId).entries()) Rows.push({ Kind: Post.Category === "safety" ? "safety" : "announcement", Template: Post.Priority === "urgent" ? "Urgent from {community}: {title}" : "New announcement in {community}: {title}", Params: { title: Post.Title, community: Titles[Post.CommunityId]! }, Href: `/p/${Post.Id}`, Hours: 2 + Position * 30, IsRead: Position > 0, CommunityId: Post.CommunityId, Priority: Post.Priority });
		for (const [Position, Event] of Upcoming.filter((Item) => Mine.includes(Item.CommunityId) && Item.OrganizerId !== UserId).entries()) Rows.push({ Kind: "invitation", Template: "{name} invited you to {title}", Params: { name: Names[Event.OrganizerId!]!, title: Event.Title }, Href: `/events/${Event.Id}`, Hours: 5 + Position * 27, IsRead: Position > 0, ActorId: Event.OrganizerId!, CommunityId: Event.CommunityId });
		const Listing = await FindListing(UserId);
		const Asker = Key === "zuzana" ? People.nina : People.zuzana;
		if (Listing) Rows.push({ Kind: "listing", Template: "{name} would like to borrow {title}.", Params: { name: Names[Asker]!, title: Listing.Title }, Href: `/market/${Listing.Id}`, Hours: 22, ActorId: Asker, CommunityId: Listing.CommunityId });
		for (const CommunityId of Mine.slice(0, 1)) Rows.push({ Kind: "membership", Template: "Welcome. You are now a member of {community}.", Params: { community: Titles[CommunityId]! }, Href: "/communities", Hours: 400, IsRead: true, CommunityId });
		if (Rows.length > 0) await Db.insert(Tables.Notifications).values(Rows.map(({ Hours, IsRead, ...Row }) => ({ ...Row, UserId, CreatedAt: Ago(Hours), ReadAt: IsRead ? Ago(Hours - 0.5) : null, DeliveredAt: Ago(Hours) })));
	}
	await Db.insert(Tables.NotificationPreferences).values([
		{ UserId: People.martin, Kind: "listing", InApp: true, Push: true, Email: false },
		{ UserId: People.zuzana, Kind: "reply", InApp: true, Push: true, Email: false },
	]);
	await Db.update(Tables.Profiles).set({ Digest: "daily" }).where(eq(Tables.Profiles.UserId, People.hana));
}
