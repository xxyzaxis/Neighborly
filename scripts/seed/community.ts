import { and, eq, inArray, sql } from "drizzle-orm";

import { Db, Tables } from "@/server/db";

import { Ago, At, type Context } from "./context";

type Reply = [Author: string, Body: string, HoursLater: number];
type Item = { By: string; Days: number; Category?: "general" | "question" | "help" | "recommendation"; Title: string; Body: string; Replies?: Reply[]; Likes?: number; Language?: "en" | "sk" };

export async function Seed(Shared: Context) {
	const { People, Extras, Communities } = Shared;
	const Neighbor = (Position: number) => Extras[Position % Extras.length]!;
	await Db.update(Tables.Communities).set({
		Shortcuts: [{ Label: "Building manager", Url: "https://example.com/manager" }, { Label: "Report a fault", Url: "/issues/new" }, { Label: "Book the common room", Url: "/facilities" }, { Label: "Waste collection calendar", Url: "https://example.com/waste" }],
		Rules: "Respect quiet hours from 22:00 to 6:00.\nReport faults here, not in the elevator.\nBe kind. Disagree with ideas, not with people.\nWhat we discuss here stays among residents.\nNo flat numbers in public posts.",
	}).where(eq(Tables.Communities.Id, Communities.building));
	await Db.update(Tables.Communities).set({ Rules: "Stay on topic.\nNo photos of other people's children without asking.\nBe kind. We are all tired.", WelcomeMessage: "Welcome. Introduce yourself, tell us how old your kids are, and look through the hand-me-downs." }).where(eq(Tables.Communities.Id, Communities.parents));
	await Db.update(Tables.Communities).set({ Rules: "Nobody gets left behind.\nTell Adam early if you cannot come.", WelcomeMessage: "We meet on Tuesdays at 18:30 by the park gate. No pace is too slow." }).where(eq(Tables.Communities.Id, Communities.runners));
	await Db.insert(Tables.CommunityEmailDomains).values({ CommunityId: Communities.parents, Domain: "school.example" }).onConflictDoNothing();

	await Db.insert(Tables.Memberships).values({ CommunityId: Communities.building2, UserId: People.lucia, Role: "admin", VerifiedAt: Ago(1500), VerifiedMethod: "manual", CreatedAt: Ago(1500) }).onConflictDoNothing();

	const Notices: { In: "building" | "town" | "district"; By: string; Days: number; Title: string; Body: string; Priority?: "normal" | "important" | "urgent"; EndsAfter?: number; Reach: number; IsPinned?: boolean }[] = [
		{ In: "building", By: People.lucia, Days: 5, Title: "Snow: shovels and salt are by the back door", Body: "If you leave early and the path is white, please take a shovel for two minutes. Salt goes only on the steps, not on the grass. The service comes at 6:30 when more than five centimeters fall.", EndsAfter: 60, Reach: 21 },
		{ In: "building", By: People.lucia, Days: 11, Title: "Elevator inspection passed", Body: "The yearly inspection found no faults. The certificate hangs next to the control panel. The next one is due in twelve months.", Reach: 23 },
		{ In: "building", By: People.jozef, Days: 19, Title: "New codes for the bicycle room", Body: "The code for the bicycle room changed on Monday. Come and see me or Lucia and we will tell you the new one in person. Please do not write it here.", Reach: 18 },
		{ In: "building", By: People.lucia, Days: 33, Title: "Minutes from the owners' meeting", Body: "We agreed on three things: the facade survey goes ahead in spring, the repair fund stays at 0.65 € per square meter, and the courtyard gets two new benches. The full minutes are with me, and I will gladly lend you a copy.", Reach: 25 },
		{ In: "building", By: People.lucia, Days: 47, Title: "Radiators: how to air them", Body: "Heating starts this week. If a radiator stays cold at the top, open the small valve with the key from the hallway shelf until water comes out. If you are not sure, ask Jozef.", EndsAfter: 21, Reach: 20 },
		{ In: "building", By: People.lucia, Days: 62, Title: "Basement cleanout on Saturday", Body: "A container will stand in front of the building on Saturday from 9:00 to 17:00. Please take your things out of the shared part of the basement. What stays there goes with the container.", EndsAfter: 6, Priority: "important", Reach: 26 },
		{ In: "building", By: People.jozef, Days: 75, Title: "Do not let strangers into the building", Body: "Two people went door to door claiming to check gas meters. The gas company always announces its visits, and we would post it here.", Priority: "urgent", EndsAfter: 14, Reach: 27 },
		{ In: "town", By: People.admin, Days: 6, Title: "Street cleaning on Lipová and Jaseňová", Body: "Cleaning crews will work on Lipová and Jaseňová streets on Thursday from 7:30 to 15:00. Please move parked cars. (Demo notice from a fictional town office.)", EndsAfter: 7, Reach: 2 },
		{ In: "district", By: People.hana, Days: 14, Title: "Playground by the park is open again", Body: "The new surface is dry and the swings are back. Thank you to the twenty neighbors who helped to carry the old one away.", Reach: 34 },
	];
	const Residents = Object.fromEntries(await Promise.all((["building", "town", "district"] as const).map(async (Key) => [Key, (await Db.select({ Id: Tables.Memberships.UserId }).from(Tables.Memberships).where(and(eq(Tables.Memberships.CommunityId, Communities[Key]), eq(Tables.Memberships.Status, "active"))).orderBy(Tables.Memberships.UserId)).map((Row) => Row.Id)]))) as Record<"building" | "town" | "district", string[]>;
	for (const Row of Notices) {
		const PublishAt = Ago(Row.Days * 24);
		const [Post] = await Db.insert(Tables.Posts).values({ CommunityId: Communities[Row.In], AuthorId: Row.By, Category: Row.Priority === "urgent" ? "safety" : "announcement", IsOfficial: true, Title: Row.Title, Body: Row.Body, Priority: Row.Priority ?? "normal", PublishAt, CreatedAt: PublishAt, LastActivityAt: PublishAt, NotifiedAt: PublishAt, ExpiresAt: Row.EndsAfter ? Ago((Row.Days - Row.EndsAfter) * 24) : null, PinnedAt: Row.IsPinned ? PublishAt : null }).returning();
		const Readers = Residents[Row.In].filter((Id) => Id !== Row.By).slice(0, Row.Reach);
		if (Readers.length > 0) await Db.insert(Tables.AnnouncementReads).values(Readers.map((UserId, Position) => ({ PostId: Post!.Id, UserId, ReadAt: new Date(Math.min(Date.now(), PublishAt.getTime() + (Position + 1) * 2_700_000)) }))).onConflictDoNothing();
	}
	await Db.insert(Tables.Posts).values({ CommunityId: Communities.building, AuthorId: People.lucia, Category: "announcement", IsOfficial: true, Title: "Reminder: meter readings this week", Body: "Please write your water meter readings on the sheet by the mailboxes until Friday.", PublishAt: At(3, 17), LastActivityAt: At(3, 17) });

	const Stories: Item[] = [
		{ By: People.martin, Days: 80, Category: "question", Title: "Where do you recycle glass around here?", Body: "The container by the shop is gone. Is there another one within walking distance?", Replies: [[People.jozef, "Behind the kindergarten, next to the blue ones.", 2], [People.katarina, "And there is one at the tram stop.", 5]], Likes: 3 },
		{ By: People.zuzana, Days: 73, Title: "Thank you for the stroller", Body: "Whoever left it by the mailboxes with a note: it is perfect, and my sister is very happy.", Likes: 9, Replies: [[Neighbor(7), "Glad it found a home. Our youngest is seven now.", 3]] },
		{ By: Neighbor(6), Days: 66, Category: "help", Title: "Could someone water my plants for a week?", Body: "We are away from the 3rd to the 10th. Six pots and one stubborn ficus.", Replies: [[People.katarina, "I pass your door every day with Bruno anyway. Leave me the key.", 1]], Likes: 4 },
		{ By: People.jozef, Days: 59, Title: "Výťah chodí ako hodinky", Body: "Technik vymenil riadiacu dosku. Ak by predsa len zastal medzi poschodiami, stlačte zvonček a počkajte, neskúšajte otvárať dvere.", Language: "sk", Likes: 11 },
		{ By: Neighbor(9), Days: 52, Category: "question", Title: "Who has the key to the drying room?", Body: "The hook is empty again.", Replies: [[People.lucia, "I do. I am having a spare made, it will hang there from Monday.", 4]] },
		{ By: Neighbor(12), Days: 45, Category: "recommendation", Title: "A good locksmith", Body: "The lock on our door gave up at night. The locksmith from the corner came within the hour and charged what he had said on the phone.", Likes: 6, Replies: [[People.martin, "Saved, thank you.", 9]] },
		{ By: People.peter, Days: 38, Category: "question", Title: "Is the internet slow for you too?", Body: "Every evening after eight, for about a week.", Replies: [[Neighbor(14), "Same here on the fourth floor.", 1], [Neighbor(5), "They told me they are repairing a cable until Friday.", 3], [People.peter, "Good to know. Thanks.", 4]], Likes: 5 },
		{ By: Neighbor(17), Days: 31, Title: "Found a child's glove", Body: "Red, left hand. It is waiting on the radiator in the hallway.", Likes: 7 },
		{ By: Neighbor(19), Days: 26, Category: "help", Title: "Carrying a sofa down two floors", Body: "Saturday morning, ten minutes for three people. Coffee included.", Replies: [[People.martin, "I am in.", 1], [Neighbor(22), "Me too, but after ten.", 6]], Likes: 3 },
		{ By: People.katarina, Days: 20, Category: "question", Title: "Would anyone join a small herb bed in the courtyard?", Body: "I have the seeds and the enthusiasm. I am missing soil and two people with a shovel.", Replies: [[People.zuzana, "Count on me and the kids.", 2], [People.jozef, "Rýľ mám, zemina bude v sobotu.", 7], [People.lucia, "I will ask the owners, but I see no reason against it.", 20]], Likes: 14 },
		{ By: Neighbor(24), Days: 13, Title: "Packages at the door", Body: "The courier leaves everything on the ground floor lately. I took two parcels upstairs so they would not disappear. Ring at my door, second floor left.", Likes: 12, Replies: [[Neighbor(11), "One of them is mine. Thank you.", 2]] },
		{ By: Neighbor(27), Days: 8, Category: "question", Title: "Does anybody have a long ladder?", Body: "Two light bulbs in our hallway ceiling are out of reach.", Replies: [[People.jozef, "Mám dvojdielny, stavte sa.", 1]] },
	];
	for (const Row of Stories) {
		const Moment = Ago(Row.Days * 24 + 3);
		const [Post] = await Db.insert(Tables.Posts).values({ CommunityId: Communities.building, AuthorId: Row.By, Category: Row.Category ?? "general", Title: Row.Title, Body: Row.Body, Language: Row.Language ?? "en", PublishAt: Moment, CreatedAt: Moment, LastActivityAt: Moment, NotifiedAt: Moment, CommentCount: Row.Replies?.length ?? 0, ReactionCount: Row.Likes ?? 0 }).returning();
		if (Row.Replies) await Db.insert(Tables.Comments).values(Row.Replies.map(([AuthorId, Body, Later]) => ({ PostId: Post!.Id, AuthorId, Body, CreatedAt: new Date(Moment.getTime() + Later * 3_600_000) })));
		const Fans = Residents.building.filter((Id) => Id !== Row.By).slice(Row.Days % 9, (Row.Days % 9) + (Row.Likes ?? 0));
		if (Fans.length > 0) await Db.insert(Tables.Reactions).values(Fans.map((UserId, Position) => ({ PostId: Post!.Id, UserId, CreatedAt: new Date(Math.min(Date.now(), Moment.getTime() + (Position + 1) * 5_400_000)) }))).onConflictDoNothing();
	}

	const [Poster] = await Db.select({ Id: Tables.Invitations.Id }).from(Tables.Invitations).where(eq(Tables.Invitations.Code, "LIPOVA12"));
	if (Poster) await Db.update(Tables.Invitations).set({ Uses: 23 }).where(eq(Tables.Invitations.Id, Poster.Id));
	await Db.insert(Tables.Invitations).values([
		{ Code: "VCHODB26", CommunityId: Communities.building, CreatedBy: People.lucia, Label: "Letters for entrance B", GrantsVerified: true, SkipsApproval: true, MaxUses: 24, Uses: 9, ExpiresAt: At(40, 12), CreatedAt: Ago(900) },
		{ Code: "MEETNGXQ", CommunityId: Communities.building, CreatedBy: People.lucia, Label: "Owners' meeting in autumn", MaxUses: 60, Uses: 14, ExpiresAt: Ago(700), CreatedAt: Ago(1500) },
		{ Code: "ZUZANA7K", CommunityId: Communities.building, CreatedBy: People.zuzana, MaxUses: 200, Uses: 2, CreatedAt: Ago(1100) },
		{ Code: "NEWFLAT9", CommunityId: Communities.building, CreatedBy: People.lucia, Label: "Email", Email: "new.tenant@example.com", GrantsVerified: true, SkipsApproval: true, MaxUses: 1, ExpiresAt: At(18, 12), CreatedAt: Ago(280) },
		{ Code: "PARENTS5", CommunityId: Communities.parents, CreatedBy: People.zuzana, Label: "School notice board", Uses: 3, CreatedAt: Ago(1300) },
	]).onConflictDoNothing();
	await Db.execute(sql`update memberships m set flat = s.position::text, entrance = case when s.position <= 24 then 'A' else 'B' end from (select user_id, row_number() over (order by created_at, user_id) as position from memberships where community_id = ${Communities.building}) s where m.community_id = ${Communities.building} and m.user_id = s.user_id and s.position % 9 <> 0`);
	await Db.update(Tables.Memberships).set({ InvitedBy: People.zuzana }).where(and(eq(Tables.Memberships.CommunityId, Communities.building), inArray(Tables.Memberships.UserId, [Neighbor(8), Neighbor(15)])));
	await Db.update(Tables.Memberships).set({ CreatedAt: sql`now() - make_interval(days => (abs(hashtext(${Tables.Memberships.UserId})) % 78) + 1)` }).where(and(eq(Tables.Memberships.CommunityId, Communities.building), inArray(Tables.Memberships.UserId, Extras.slice(12, 30))));
	await Db.insert(Tables.AuditLogs).values([
		{ ActorId: People.lucia, CommunityId: Communities.building, Action: "community.updated", TargetType: "community", TargetId: Communities.building, Data: { Fields: ["Rules"] }, CreatedAt: Ago(1400) },
		{ ActorId: People.lucia, CommunityId: Communities.building, Action: "member.role_changed", TargetType: "user", TargetId: People.jozef, Data: { UserId: People.jozef, From: "member", To: "moderator" }, CreatedAt: Ago(1250) },
		{ ActorId: People.lucia, CommunityId: Communities.building, Action: "invitation.created", TargetType: "invitation", Data: { Label: "Letters for entrance B" }, CreatedAt: Ago(900) },
		...[8, 15, 21, 26].map((Position, Index) => ({ ActorId: Index % 2 ? People.jozef : People.lucia, CommunityId: Communities.building, Action: "member.approved", TargetType: "user", TargetId: Neighbor(Position), Data: { UserId: Neighbor(Position), IsVerified: true }, CreatedAt: Ago(700 - Index * 130) })),
	]);
}
