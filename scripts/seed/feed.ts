import { eq, sql } from "drizzle-orm";

import { Db, Tables } from "@/server/db";

import { Ago, At, type CommunityKey, type Context, type PersonKey } from "./context";

type Reply = { By: PersonKey | number; Text: string; After: number; Helpful?: number; Replies?: Reply[] };
type Entry = {
	In: CommunityKey;
	By: PersonKey | number;
	Hours: number;
	Title?: string;
	Body?: string;
	Category?: typeof Tables.Posts.$inferInsert.Category;
	Extra?: Partial<typeof Tables.Posts.$inferInsert>;
	Poll?: { Options: [string, number][]; Closes: Date; Multiple?: boolean };
	Likes?: number;
	Kinds?: string[];
	Reads?: number;
	Confirmed?: number;
	Replies?: Reply[];
};

const NextTuesday = new Date(Date.now() + (((9 - new Date().getDay()) % 7) || 7) * 86_400_000).toISOString().slice(0, 10);

const Entries: Entry[] = [
	{ In: "building", By: "lucia", Hours: 3, Title: "No hot water on Tuesday, 8:00 to 14:00", Body: "The heating company is replacing the main valve in the basement. Hot water will be off in the whole building on Tuesday from 8:00 to 14:00. Cold water is not affected.\n\nPlease keep the taps closed during that time, so the pipes do not fill with air. If the water is still cold after 15:00, write under this post.", Category: "announcement", Extra: { IsOfficial: true, Priority: "important", AboutOn: NextTuesday, ExpiresAt: At(5, 18) }, Reads: 19, Confirmed: 11, Likes: 4, Kinds: ["thanks"], Replies: [
		{ By: "zuzana", After: 0.5, Text: "Thank you for telling us early. Does this include the shared laundry room?", Replies: [{ By: "lucia", After: 0.8, Text: "Yes, the laundry room too. Cold programs will work.", Helpful: 5 }] },
		{ By: "jozef", After: 1.4, Text: "Budem doma celý deň, ak by firma potrebovala pustiť do pivnice." , Helpful: 3 },
	] },
	{ In: "building", By: "lucia", Hours: 220, Title: "Who to call when something breaks", Body: "Elevator stuck: the number is on the panel inside, day and night.\nWater or heating: write to me here first, evenings too.\nLight on the stairs: report it as an issue, so everyone sees it is known.\n\nIn danger, always call 112 first.", Category: "announcement", Extra: { IsOfficial: true, PinnedAt: Ago(219), CommentsEnabled: false }, Reads: 24, Likes: 9, Kinds: ["thanks", "like"] },
	{ In: "district", By: "hana", Hours: 7, Title: "Water main repair on Topoľová: the street is closed until Friday", Body: "Topoľová is closed to cars between the school and the pharmacy until Friday evening. The pavement stays open on the park side. Bus 61 stops at Jaseňová instead.\n\nThe town office expects no water outage. We will update this post if that changes.", Category: "safety", Extra: { IsOfficial: true, Priority: "urgent", ExpiresAt: At(4, 20) }, Reads: 41, Confirmed: 23, Likes: 12, Kinds: ["thanks", "like"], Replies: [
		{ By: 4, After: 0.7, Text: "Can we still get out of the garages behind number 18?", Replies: [{ By: "hana", After: 1.2, Text: "Yes, through Jaseňová. There is a sign and a person directing traffic in the morning.", Helpful: 8 }, { By: 4, After: 1.5, Text: "Great, thank you." }] },
		{ By: 12, After: 2.1, Text: "The detour sign near the pharmacy has fallen over. I put it back up, but it is windy." , Helpful: 4 },
	] },
	{ In: "town", By: "admin", Hours: 30, Title: "Large waste collection on Saturday, 8:00 to 12:00", Body: "Containers for furniture, mattresses, and large appliances will stand in the car park behind the sports hall. Electronics go in the separate cage. Paint and chemicals are not accepted this time.", Category: "announcement", Extra: { IsOfficial: true, ExpiresAt: At(8, 12) }, Reads: 2, Likes: 2 },
	{ In: "district", By: "martin", Hours: 2, Title: "Which dentist here takes new patients?", Body: "I moved here in spring and my old dentist is an hour away. It does not have to be close to home, just someone who picks up the phone.", Category: "question", Likes: 3, Kinds: ["same"] },
	{ In: "district", By: "zuzana", Hours: 9, Title: "Is the pool at the sports hall open during the holidays?", Body: "The website still shows last year's hours.", Category: "question", Likes: 5, Kinds: ["same", "like"], Replies: [
		{ By: "adam", After: 0.6, Text: "Yes, but shorter: 10:00 to 18:00 on weekdays. Closed on Sundays. I was there yesterday.", Helpful: 11, Replies: [{ By: "zuzana", After: 0.9, Text: "Perfect, thank you. Do children need a cap?" }, { By: "adam", After: 1.1, Text: "Everyone does. They lend them at the desk for a euro." , Helpful: 6 }] },
		{ By: 21, After: 3, Text: "Before ten in the morning it is almost empty, if you want a quiet lane." , Helpful: 4 },
	] },
	{ In: "district", By: "jozef", Hours: 14, Title: "Kto mi poradí s orezaním starej jablone?", Body: "Strom má vyše štyridsať rokov a posledné dva roky takmer nerodí. Nechcem mu ublížiť. Kedy je najlepší čas a koľko sa dá naraz odrezať?", Category: "question", Extra: { Language: "sk", Area: "Záhradky pri potoku" }, Likes: 6, Replies: [
		{ By: 8, After: 1.5, Text: "Koncom zimy, kým nezačne prúdiť miazga. Najviac tretinu koruny za rok, inak vyženie samé vlky.", Helpful: 13, Replies: [{ By: "jozef", After: 2, Text: "Ďakujem, presne toto som potreboval počuť. Tak to rozložím na tri roky." }] },
		{ By: "zuzana", After: 4, Text: "My sme mali na vedľajšej záhradke pána zo záhradkárskeho zväzu. Prišiel sa pozrieť zadarmo. Pohľadám kontakt." , Helpful: 5 },
	] },
	{ In: "district", By: "katarina", Hours: 18, Title: "The vet on Brezová is open on Sundays", Body: "Bruno ate something he should not have on Sunday morning. They saw us within twenty minutes, explained every step, and the bill was fair. Parking is in the yard at the back.", Category: "recommendation", Extra: { Area: "Brezová" }, Likes: 17, Kinds: ["thanks", "like"], Replies: [
		{ By: "nina", After: 0.4, Text: "Good to know. How is Bruno now?", Replies: [{ By: "katarina", After: 0.5, Text: "Back to stealing socks, so completely fine." }] },
		{ By: 30, After: 5, Text: "We have been going there for years with two cats. Agree with everything." , Helpful: 3 },
	] },
	{ In: "district", By: "adam", Hours: 26, Title: "Which Saturday suits you for the park cleanup?", Body: "We need about three hours. Gloves and bags are arranged, coffee as well.", Category: "poll", Poll: { Options: [["The first Saturday", 14], ["The second Saturday", 23], ["Either is fine", 9]], Closes: At(4, 20) }, Likes: 8, Replies: [{ By: "hana", After: 1, Text: "The town will lend us two carts if we confirm the date by Thursday." , Helpful: 7 }] },
	{ In: "district", By: "tomas", Hours: 34, Body: "Somebody left a bike pump at the stand by the tram stop and wrote “for everyone” on it. It is still there a week later. I like living here.", Likes: 31, Kinds: ["like", "thanks"], Replies: [{ By: 15, After: 2, Text: "I used it on Monday. It even has both valve heads." }] },
	{ In: "district", By: 6, Hours: 41, Title: "New bakery opens on the corner of Lipová and Školská", Body: "The windows are uncovered and there is a note on the door: open from Monday, 6:30. They were testing the ovens this morning and the whole street smelled of it.", Category: "news", Extra: { Area: "Lipová and Školská" }, Likes: 26, Replies: [{ By: "eva", After: 1, Text: "They bake for my café already. The rye loaf is worth getting up for." , Helpful: 9 }, { By: 17, After: 6, Text: "Finally somewhere open before seven." }] },
	{ In: "district", By: "milan", Hours: 50, Title: "Somebody is ringing doorbells and offering to check electricity meters", Body: "He was on Jaseňová yesterday around five, with a badge but no company name. The distribution company always sends a letter first and never asks for money at the door. Do not let him in, and call 158 if he insists.", Category: "safety", Extra: { Area: "Jaseňová" }, Likes: 22, Kinds: ["thanks"], Replies: [
		{ By: 2, After: 0.6, Text: "He was at our building too. My mother sent him away.", Replies: [{ By: "milan", After: 0.9, Text: "Good for her. Please tell the older neighbors who are not on here." , Helpful: 12 }] },
		{ By: 25, After: 2, Text: "I called the company. They confirmed nobody is working in this area this week." , Helpful: 15 },
	] },
	{ In: "building", By: "zuzana", Hours: 21, Title: "Can we leave the stroller under the stairs?", Body: "It does not block the way, but I would rather ask first. The basement stairs are hard with two kids.", Category: "question", Likes: 4, Replies: [
		{ By: "jozef", After: 0.5, Text: "Mne nevadí. Len nech sa dá dostať k hydrantu.", Helpful: 4 },
		{ By: "lucia", After: 1, Text: "The space on the left is fine. The right side has to stay clear because of the hydrant. I will put up a small sign, so nobody wonders.", Helpful: 9 },
	] },
	{ In: "building", By: "lucia", Hours: 70, Title: "What should we plant in the courtyard?", Body: "The budget covers one of these this year. The rest can wait for next spring.", Category: "poll", Poll: { Options: [["Two cherry trees", 9], ["Herb beds everyone can use", 12], ["Grass and a bench", 5]], Closes: At(6, 21) }, Likes: 7 },
	{ In: "building", By: "katarina", Hours: 96, Body: "Whoever fixed the squeaky front door: thank you. Bruno no longer barks every time somebody comes home.", Likes: 14, Kinds: ["like", "same"], Replies: [{ By: "jozef", After: 3, Text: "Stačila kvapka oleja." , Helpful: 6 }] },
	{ In: "parents", By: "nina", Hours: 12, Title: "Free math help on Thursdays", Body: "I have two hours on Thursday afternoons in the school library, grades 5 to 9. No sign-up, just come with the homework that will not cooperate.", Likes: 11, Kinds: ["thanks"], Replies: [{ By: "zuzana", After: 1, Text: "Fractions have been a daily drama here. We will be there." }] },
	{ In: "parents", By: "katarina", Hours: 60, Title: "Pediatrician who speaks calmly to scared children?", Body: "Our son is afraid of doctors after the hospital. We are looking for somebody patient.", Category: "question", Replies: [{ By: "nina", After: 2, Text: "The practice above the pharmacy on Školská. She lets the children listen to her heart first." , Helpful: 5 }] },
	{ In: "runners", By: "adam", Hours: 28, Body: "Tuesday route: from the fountain, along the stream, back through the park. 5 km, flat, about 35 minutes. We wait for everyone at the bridge. Bring a light.", Likes: 6, Replies: [{ By: "martin", After: 2, Text: "First time for me. Is it fine if I walk parts of it?", Replies: [{ By: "adam", After: 2.4, Text: "Of course. Somebody always walks with the last person.", Helpful: 4 }] }] },
	{ In: "building2", By: "milan", Hours: 80, Title: "New bike racks are in the basement", Body: "Twelve places, first come, first served. Please remove bikes nobody uses by the end of the month.", Category: "announcement", Extra: { IsOfficial: true }, Likes: 1 },
	{ In: "district", By: 11, Hours: 110, Title: "Where do you take old clothes that are still good?", Body: "The container by the shop has been full for weeks.", Category: "question", Likes: 7, Replies: [{ By: "hana", After: 3, Text: "The community center takes them on Wednesdays from 15:00. Clean and in bags, please." , Helpful: 10 }, { By: 33, After: 9, Text: "The shelter near the station is always short of men's winter jackets." , Helpful: 8 }] },
	{ In: "district", By: "eva", Hours: 130, Title: "Ďakujem všetkým za sobotu", Body: "Prišlo vás toľko, že sa minuli aj koláče na nedeľu. Nabudúce pripravím viac stoličiek. Ak si niekto zabudol modrý dáždnik, čaká za pultom.", Extra: { Language: "sk" }, Likes: 24, Kinds: ["like", "thanks"], Replies: [{ By: 19, After: 5, Text: "Ten makový bol najlepší v meste." }] },
	{ In: "district", By: 27, Hours: 150, Title: "A tailor who can fix a zipper the same day", Body: "The small workshop in the passage behind the post office. Eight euros, ready in two hours, and she told me honestly that the second jacket was not worth repairing.", Category: "recommendation", Extra: { Area: "Passage behind the post office" }, Likes: 19 },
	{ In: "district", By: "nina", Hours: 175, Title: "The library is looking for people to read to children", Body: "One hour, once a month, on Saturday mornings. You choose the book. Write to me here and I will pass it on.", Category: "news", Likes: 13, Replies: [{ By: 14, After: 4, Text: "I would love to. I do a good dragon voice." , Helpful: 3 }] },
	{ In: "district", By: 35, Hours: 200, Title: "Who else hears the loud ventilation at night?", Body: "It starts around eleven, somewhere near the supermarket.", Category: "question", Likes: 9, Kinds: ["same"], Replies: [
		{ By: 36, After: 1, Text: "Yes. Since last week." }, { By: 37, After: 1.5, Text: "It is the cooling on the supermarket roof. You can see it from our balcony." , Helpful: 9 }, { By: 38, After: 2, Text: "I wrote to the manager on Friday. No answer yet." }, { By: "milan", After: 3, Text: "It sounds like a worn bearing. An hour of work for a technician, not a big repair." , Helpful: 11 },
		{ By: 38, After: 26, Text: "The manager called back. A technician is coming on Wednesday." , Helpful: 14 }, { By: 35, After: 27, Text: "Thank you for calling them. I will write here if it gets quiet." }, { By: 36, After: 75, Text: "Last night was silent." , Helpful: 6 }, { By: 35, After: 76, Text: "Same here. Solved, it seems." },
	] },
];

export async function Seed(Shared: Context) {
	const { People, Extras, Communities } = Shared;
	const IdOf = (Name: PersonKey | number) => (typeof Name === "number" ? Extras[Name]! : People[Name]);
	const Members = async (CommunityId: string) => (await Db.select({ Id: Tables.Memberships.UserId, Status: Tables.Memberships.Status }).from(Tables.Memberships).where(eq(Tables.Memberships.CommunityId, CommunityId))).filter((Row) => Row.Status === "active").map((Row) => Row.Id);
	for (const [Position, Item] of Entries.entries()) {
		const CommunityId = Communities[Item.In];
		const AuthorId = IdOf(Item.By);
		const PublishAt = Ago(Item.Hours);
		const Crowd = (await Members(CommunityId)).filter((Id) => Id !== AuthorId);
		const Turned = [...Crowd.slice((Position * 7) % Crowd.length), ...Crowd.slice(0, (Position * 7) % Crowd.length)];
		let PollId: string | null = null;
		if (Item.Poll) {
			const [Poll] = await Db.insert(Tables.Polls).values({ CommunityId, Question: Item.Title!, Multiple: Item.Poll.Multiple ?? false, ClosesAt: Item.Poll.Closes, CreatedAt: PublishAt }).returning();
			PollId = Poll!.Id;
			const Options = await Db.insert(Tables.PollOptions).values(Item.Poll.Options.map(([Label], Index) => ({ PollId: Poll!.Id, Label, Position: Index }))).returning();
			const Voters = Turned.filter((Id) => !Object.values(People).includes(Id) || Id === People.zuzana);
			let Next = 0;
			const Votes = Item.Poll.Options.flatMap(([, Total], Index) => Voters.slice(Next, (Next += Total)).map((UserId) => ({ PollId: Poll!.Id, OptionId: Options[Index]!.Id, UserId })));
			await Db.insert(Tables.PollVotes).values(Votes);
		}
		const [Post] = await Db.insert(Tables.Posts).values({ CommunityId, AuthorId, Category: Item.Category ?? "general", Title: Item.Title ?? "", Body: Item.Body ?? "", PublishAt, CreatedAt: PublishAt, LastActivityAt: PublishAt, NotifiedAt: PublishAt, PollId, ...Item.Extra }).returning();
		await Db.insert(Tables.PostFollows).values({ PostId: Post!.Id, UserId: AuthorId });
		const Fans = Turned.slice(0, Item.Likes ?? 0);
		if (Fans.length > 0) await Db.insert(Tables.Reactions).values(Fans.map((UserId, Index) => ({ PostId: Post!.Id, UserId, Kind: Item.Kinds?.[Index % 3 === 0 ? Item.Kinds.length - 1 : 0] ?? "like" })));
		const Demo = [People.martin, People.eva, People.jozef];
		const Readers = Crowd.filter((Id) => !Demo.includes(Id)).slice(0, Item.Reads ?? 0);
		if (Readers.length > 0) await Db.insert(Tables.AnnouncementReads).values(Readers.map((UserId, Index) => ({ PostId: Post!.Id, UserId, ReadAt: Ago(Item.Hours * 0.8), AcknowledgedAt: Index < (Item.Confirmed ?? 0) ? Ago(Item.Hours * 0.7) : null })));
		let Latest = PublishAt;
		const Add = async (Reply: Reply, ParentId: string | null, Depth: number) => {
			const CreatedAt = new Date(Math.min(Date.now() - 60_000, PublishAt.getTime() + Reply.After * 3_600_000));
			if (CreatedAt > Latest) Latest = CreatedAt;
			const Helpers = Turned.filter((Id) => Id !== IdOf(Reply.By)).slice(0, Reply.Helpful ?? 0);
			const [Row] = await Db.insert(Tables.Comments).values({ PostId: Post!.Id, AuthorId: IdOf(Reply.By), Body: Reply.Text, ParentId, Depth, HelpfulCount: Helpers.length, CreatedAt }).returning();
			if (Helpers.length > 0) await Db.insert(Tables.CommentHelpfuls).values(Helpers.map((UserId) => ({ CommentId: Row!.Id, UserId })));
			for (const Child of Reply.Replies ?? []) await Add(Child, Row!.Id, Depth + 1);
		};
		for (const Reply of Item.Replies ?? []) await Add(Reply, null, 0);
		await Db.update(Tables.Posts).set({ LastActivityAt: Latest, ReactionCount: Fans.length, CommentCount: sql`(select count(*) from comments where post_id = ${Post!.Id})` }).where(eq(Tables.Posts.Id, Post!.Id));
		if (Item.Title?.startsWith("The vet on Brezová") || Item.Title?.startsWith("A tailor")) await Db.insert(Tables.SavedItems).values({ UserId: People.martin, PostId: Post!.Id });
		if (Item.Title?.startsWith("Who else hears")) await Db.insert(Tables.PostFollows).values({ PostId: Post!.Id, UserId: People.martin }).onConflictDoNothing();
	}
	await Db.insert(Tables.UserFollows).values([{ FollowerId: People.martin, FollowedId: People.adam }, { FollowerId: People.martin, FollowedId: People.nina }, { FollowerId: People.zuzana, FollowedId: People.nina }]).onConflictDoNothing();
}
