import { Db, Tables } from "@/server/db";

import { Ago, type Context } from "./context";

export async function Seed(Shared: Context) {
	const { People, Extras, Communities } = Shared;
	const Person = (Position: number) => Extras[Position]!;
	const Write = async (CommunityId: string, AuthorId: string, Hours: number, Title: string, Body: string, IsRemoved = false) => {
		const Moment = Ago(Hours);
		const [Post] = await Db.insert(Tables.Posts).values({ CommunityId, AuthorId, Title, Body, PublishAt: Moment, CreatedAt: Moment, LastActivityAt: Moment, NotifiedAt: Moment, RemovedAt: IsRemoved ? Ago(Hours - 5) : null }).returning();
		return { PostId: Post!.Id, CommunityId, TargetUserId: AuthorId, Snapshot: { Title, Body, MediaIds: [] } };
	};
	const Building = Communities.building;
	const Loan = await Write(Building, Person(13), 20, "Quick loans, no paperwork", "Need money before the holidays? Up to 5,000 € today, no questions asked. Send a deposit of 50 € and I will prepare everything.");
	const Shout = await Write(Building, Person(18), 44, "To the family above me", "If your children stomp around once more I will come up there and you will regret it. Everybody knows which flat it is.");
	const Parking = await Write(Building, Person(25), 90, "That white car again", "Third day in a row across two spaces. Learn to park or sell it.");
	const Pyramid = await Write(Building, Person(16), 610, "Earn from home", "Join my team, invest 300 € and get it back within a month. Ask me how.", true);
	await Db.insert(Tables.Reports).values([
		{ ...Loan, ReporterId: People.martin, Reason: "scam", Details: "He asked my neighbor for the deposit too.", Triage: 48, CreatedAt: Ago(18) },
		{ ...Loan, ReporterId: Person(9), Reason: "scam", Details: "", Triage: 45, CreatedAt: Ago(15) },
		{ ...Loan, ReporterId: People.katarina, Reason: "spam", Details: "", Triage: 18, CreatedAt: Ago(9) },
		{ ...Shout, ReporterId: People.zuzana, Reason: "harassment", Details: "This is about us. I would like someone to talk to him before it gets worse.", Triage: 45, CreatedAt: Ago(40) },
		{ ...Parking, ReporterId: Person(20), Reason: "other", Details: "It is my car. I was in the hospital.", Triage: 15, CreatedAt: Ago(80) },
	]);
	const [Old] = await Db.insert(Tables.Reports).values({ ...Pyramid, ReporterId: People.peter, Reason: "scam", Details: "Looks like a pyramid scheme.", Triage: 45, Status: "resolved", ResolvedBy: People.jozef, ResolvedAt: Ago(605), ResolutionNote: "Offers that require an investment are not allowed here. Several residents lost money on this one last year.", CreatedAt: Ago(608) }).returning();
	await Db.insert(Tables.Reports).values({ ...(await Write(Building, Person(22), 380, "Grill party on the roof", "Saturday at seven. Bring your own chair.")), ReporterId: Person(13), Reason: "other", Details: "I do not like it.", Triage: 10, Status: "dismissed", ResolvedBy: People.lucia, ResolvedAt: Ago(371), ResolutionNote: "An invitation to neighbors does not break any rule.", CreatedAt: Ago(376) });
	const [Removal, Restriction] = await Db.insert(Tables.ModerationActions).values([
		{ CommunityId: Building, ModeratorId: People.jozef, TargetUserId: Person(16), ReportId: Old!.Id, PostId: Pyramid.PostId, Kind: "remove_content", Reason: "Offers that require an investment are not allowed here. Several residents lost money on this one last year.", CreatedAt: Ago(605) },
		{ CommunityId: Building, ModeratorId: People.jozef, TargetUserId: Person(18), Kind: "restrict", Reason: "Rule: Be kind. Disagree with ideas, not with people.\nYou insulted two neighbors by name in the discussion about the basement.", ExpiresAt: Ago(900), CreatedAt: Ago(1070) },
		{ CommunityId: Building, ModeratorId: People.lucia, TargetUserId: Person(13), Kind: "warn", Reason: "Please do not advertise loans in the building. This is the first and last warning.", CreatedAt: Ago(1300) },
	]).returning();
	await Db.insert(Tables.Appeals).values([
		{ ActionId: Removal!.Id, UserId: Person(16), Body: "It is a real company and I have been with them for two years. Nobody has to join. I only wanted to tell people about it.", CreatedAt: Ago(60) },
		{ ActionId: Restriction!.Id, UserId: Person(18), Body: "They started it, not me.", Status: "upheld", Decision: "I read the whole discussion. Others stayed calm, and you used their names. The week without posting stands.", DecidedBy: People.lucia, DecidedAt: Ago(1040), CreatedAt: Ago(1060) },
	]);
	await Db.insert(Tables.AuditLogs).values([
		{ ActorId: People.jozef, CommunityId: Building, Action: "moderation.remove_content", TargetType: "action", TargetId: Removal!.Id, Data: { UserId: Person(16), Reason: "Offers that require an investment are not allowed here. Several residents lost money on this one last year." }, CreatedAt: Ago(605) },
		{ ActorId: People.lucia, CommunityId: Building, Action: "moderation.dismiss", TargetType: "report", TargetId: "", Data: { Reason: "An invitation to neighbors does not break any rule." }, CreatedAt: Ago(371) },
		{ ActorId: People.jozef, CommunityId: Building, Action: "moderation.restrict", TargetType: "action", TargetId: Restriction!.Id, Data: { UserId: Person(18), Reason: "You insulted two neighbors by name in the discussion about the basement.", Was: "active" }, CreatedAt: Ago(1070) },
	]);

	const Fake = await Write(Communities.district, Person(41), 30, "Police warning, please share", "Do not open the door to anyone with a blue folder. They spray gas and empty your flat. A friend of a friend works at the station.");
	await Db.insert(Tables.Reports).values([
		{ ...Fake, ReporterId: People.nina, Reason: "misinformation", Details: "The police say on their site that this message has been going around for years.", Triage: 45, CreatedAt: Ago(28) },
		{ ...Fake, ReporterId: People.adam, Reason: "misinformation", Details: "", Triage: 45, CreatedAt: Ago(22) },
	]);
	const Threat = await Write(Communities.district, Person(47), 52, "About the new café", "People like them do not belong in our street. We should make sure they understand it.");
	await Db.insert(Tables.Reports).values({ ...Threat, ReporterId: People.eva, Reason: "hate", Details: "Toto je o mojej kaviarni a mojich ľuďoch.", Triage: 60, Status: "escalated", ResolutionNote: "This may be a threat. I do not want to decide it alone.", CreatedAt: Ago(50) });
}
