import { existsSync } from "node:fs";
import path from "node:path";

import { and, eq, inArray } from "drizzle-orm";

import { AddDays, AddMonths, FromWall, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";

import { Ago, Center, SeedImage, type CommunityKey, type Context, type PersonKey } from "./context";

type Plan = {
	Community: CommunityKey;
	By: PersonKey;
	Title: string;
	Description: string;
	Category: string;
	Day: number;
	Weekday?: number;
	Holiday?: string;
	Start: string;
	End: string;
	Venue: string;
	Image?: string;
	Point?: [number, number];
	Capacity?: number;
	Repeat?: ["weekly" | "biweekly" | "monthly", number];
	Going?: PersonKey[];
	Maybe?: PersonKey[];
	Crowd?: number;
	Language?: "sk";
	Comments?: [PersonKey, string][];
	Set?: Partial<typeof Tables.Events.$inferInsert>;
};

const Plans: Plan[] = [
	{ Community: "building", By: "lucia", Title: "Residents' meeting: elevator and courtyard", Category: "meeting", Day: 5, Start: "18:00", End: "19:30", Venue: "Common room, ground floor", Crowd: 19, Going: ["jozef", "martin", "katarina"], Maybe: ["zuzana"], Set: { IsOfficial: true }, Description: "Three points this time:\n1. Two quotes for the elevator repair\n2. Bike racks in the courtyard\n3. Winter cleaning rota\n\nBoth quotes are on the noticeboard by the mailboxes. If you cannot come, write your questions below and I will bring them up.", Comments: [["jozef", "I can explain the difference between the two quotes. I went through both with the technician."], ["zuzana", "Could we start with the bike racks? I have to leave at seven."], ["lucia", "Good idea, bike racks go first."]] },
	{ Community: "district", By: "hana", Title: "Saturday cleanup along the stream", Category: "volunteering", Day: 7, Weekday: 6, Start: "09:00", End: "12:00", Venue: "Footbridge behind the school", Image: "cleanup.jpg", Point: [0.004, -0.006], Crowd: 23, Going: ["jozef", "nina", "milan"], Maybe: ["tomas", "zuzana"], Set: { NeedsVolunteers: true, Visibility: "public", IsOfficial: true, PromotedUntil: new Date(Date.now() + 15 * 86_400_000) }, Description: "We walk from the footbridge to the playground and pick up what the autumn left behind. The town lends us gloves and bags and takes everything away afterwards.\n\nWear shoes that may get wet. Children are welcome with an adult. Tea and cake at the end.", Comments: [["nina", "My class would like to join, that is about twelve children and two parents."], ["hana", "Wonderful. I will ask the town for smaller gloves."], ["milan", "I can bring a trailer for the heavy things."]] },
	{ Community: "runners", By: "adam", Title: "Tuesday easy 5 km", Category: "sports", Day: 1, Weekday: 2, Start: "18:30", End: "19:30", Venue: "Park gate by the tram stop", Image: "running.jpg", Point: [-0.003, 0.004], Repeat: ["weekly", 12], Going: ["tomas"], Maybe: ["martin"], Description: "One loop around the park at a pace where you can still talk. Nobody gets left behind. Bring a light, the back path is dark.", Comments: [["martin", "I have not run since school. Is that a problem?"], ["adam", "Not at all. We walk the hill anyway."]] },
	{ Community: "parents", By: "zuzana", Title: "Playground morning", Category: "kids", Day: 3, Start: "09:30", End: "11:30", Venue: "The big playground, benches by the slide", Image: "playground.jpg", Repeat: ["biweekly", 6], Going: ["nina"], Maybe: ["katarina"], Description: "Coffee for the adults, sand for the children. If it rains we move to the common room at Lipová 12." },
	{ Community: "district", By: "tomas", Title: "Fix your bike together", Category: "workshop", Day: 6, Start: "16:00", End: "18:30", Venue: "Yard behind the community center", Image: "bike.jpg", Point: [0.001, 0.003], Capacity: 8, Crowd: 6, Going: ["martin"], Set: { AllowMaybe: false }, Description: "Bring your bike and the thing that annoys you about it. I have stands, tools, brake pads, and a box of spare tubes. Eight places, so that everyone gets a turn.\n\nYou pay only for parts you use.", Comments: [["martin", "My gears jump on the hill. Is that something we can do in two hours?"], ["tomas", "Usually it is a five minute job. Bring it."]] },
	{ Community: "district", By: "eva", Title: "Večer pri káve s miestnou kronikárkou", Category: "culture", Day: 12, Start: "17:30", End: "19:00", Venue: "Kaviareň Štvrť, roh Lipovej a Školskej", Image: "cafe.jpg", Point: [-0.001, -0.002], Capacity: 25, Crowd: 14, Going: ["jozef"], Maybe: ["hana"], Language: "sk", Set: { Visibility: "public" }, Description: "Pani Alžbeta prinesie fotografie Lipovej z päťdesiatych rokov a porozpráva, ako tu kedysi vyzeral trh. Vstup je voľný, káva za polovicu.\n\nAk máte doma staré fotky štvrte, vezmite ich so sebou. Na mieste ich naskenujeme a hneď vrátime.", Comments: [["jozef", "Mám doma tri fotky starej električkovej zastávky, prinesiem ich."], ["eva", "Ďakujem, na tie sa veľmi teším."]] },
	{ Community: "building", By: "katarina", Title: "Courtyard punch and board games", Category: "gathering", Day: 2, Start: "17:00", End: "20:00", Venue: "Courtyard, by the linden tree", Image: "courtyard.jpg", Crowd: 9, Going: ["zuzana", "martin", "lucia"], Maybe: ["jozef"], Description: "I am making a big pot of punch, one with and one without alcohol. Bring a mug and a game you like. Bruno will be there too, on his lead.", Comments: [["zuzana", "We are bringing Ticket to Ride and two hungry children."], ["martin", "First time I will meet most of you. Looking forward to it."]] },
	{ Community: "district", By: "nina", Title: "Winter clothes and toys swap", Category: "garage_sale", Day: 15, Weekday: 6, Start: "10:00", End: "13:00", Venue: "School gym, side entrance", Image: "swap.jpg", Point: [0.003, 0.001], Crowd: 17, Going: ["zuzana"], Maybe: ["katarina", "martin"], Set: { NeedsVolunteers: true }, Description: "Bring clean things your children have outgrown and take what fits. No money changes hands. What is left goes to the shelter on Monday.\n\nWe need four people to help set up tables from 9:00." },
	{ Community: "town", By: "admin", Title: "Public consultation: tram stop redesign", Category: "meeting", Day: 14, Start: "17:00", End: "18:30", Venue: "Town office, meeting room 2", Going: ["hana"], Maybe: ["lucia"], Set: { IsOfficial: true, Visibility: "public" }, Description: "The architects show two versions of the new stop and answer questions. Plans are displayed from 16:30. The room has step-free access." },
	{ Community: "district", By: "jozef", Title: "Rez ovocných stromov pre začiatočníkov", Category: "workshop", Day: 23, Start: "10:00", End: "12:00", Venue: "Záhradková osada, brána č. 3", Point: [-0.006, -0.004], Capacity: 12, Crowd: 7, Language: "sk", Going: ["zuzana", "hana"], Description: "Ukážem, čo odrezať a čo nechať, na troch starých jabloniach. Vezmite si pracovné rukavice a nožnice, ak ich máte. Pre ostatných mám troje navyše." },
	{ Community: "building", By: "jozef", Title: "Repair hour in the basement", Category: "club", Day: 8, Start: "17:00", End: "18:00", Venue: "Basement workshop", Repeat: ["monthly", 6], Going: ["martin"], Description: "Lamps, chairs, toasters. If it has screws, we can look inside. Bring one thing per person." },
	{ Community: "district", By: "adam", Title: "New Year's walk to the lookout", Category: "sports", Day: 11, Holiday: "01-01", Start: "13:00", End: "16:00", Venue: "Last stop of tram 9", Point: [0.008, 0.009], Crowd: 11, Going: ["katarina", "tomas"], Maybe: ["nina"], Description: "About seven kilometers, mostly on forest roads. Dogs welcome. We stop for soup at the lookout if the hut is open." },
	{ Community: "building", By: "martin", Title: "Language swap: Slovak and English", Category: "club", Day: 7, Start: "19:00", End: "20:00", Venue: "Common room, ground floor", Set: { CancelledAt: Ago(20) }, Going: ["katarina", "jozef"], Description: "Half an hour in each language, over tea." },
	{ Community: "building", By: "lucia", Title: "Cellar clear-out", Category: "volunteering", Day: -12, Start: "10:00", End: "13:00", Venue: "Cellar, meet by the stairs", Crowd: 14, Going: ["jozef", "martin", "zuzana"], Set: { IsOfficial: true, NeedsVolunteers: true }, Description: "The container arrives at ten. Label what you want to keep.", Comments: [["lucia", "Thank you all. We filled the whole container and found somebody's skis from 1986."]] },
	{ Community: "district", By: "hana", Title: "Neighborhood street party", Category: "celebration", Day: -40, Start: "15:00", End: "22:00", Venue: "Lipová street, between the café and the school", Image: "street-party.jpg", Crowd: 48, Going: ["lucia", "martin", "zuzana", "eva", "tomas", "katarina", "adam"], Set: { IsOfficial: true }, Description: "Long tables, one stage, and far too much cake." },
];

export async function Seed(Shared: Context) {
	const Now = Today();
	for (const [Position, Plan] of Plans.entries()) {
		const CommunityId = Shared.Communities[Plan.Community];
		const OrganizerId = Shared.People[Plan.By];
		const IsPublic = Plan.Set?.Visibility === "public";
		const CoverId = Plan.Image && existsSync(path.join("scripts/seed/images", Plan.Image)) ? await SeedImage(Plan.Image, OrganizerId, IsPublic ? "public" : "community", IsPublic ? null : CommunityId, Plan.Title) : null;
		const Year = Number(Now.slice(0, 4));
		const Holiday = Plan.Holiday && [Year, Year + 1].map((Item) => `${Item}-${Plan.Holiday}`).find((Item) => Item > Now);
		const Earliest = AddDays(Now, Plan.Day);
		const First = Holiday || (Plan.Weekday === undefined ? Earliest : AddDays(Earliest, (Plan.Weekday - new Date(`${Earliest}T12:00:00Z`).getUTCDay() + 7) % 7));
		const [Kind, Times] = Plan.Repeat ?? (["none", 1] as const);
		const Days = Array.from({ length: Times }, (_Unused, Step) => (Kind === "monthly" ? AddMonths(First, Step) : AddDays(First, Step * (Kind === "biweekly" ? 14 : 7))));
		const CreatedAt = Ago(Plan.Day < 0 ? -Plan.Day * 24 + 200 : 20 + Position * 13);
		const Rows = await Db.insert(Tables.Events)
			.values(Days.map((Day) => ({ CommunityId, OrganizerId, SeriesId: null, Title: Plan.Title, Description: Plan.Description, Category: Plan.Category, CoverId, StartsAt: FromWall(Day, Plan.Start, "Europe/Bratislava"), EndsAt: FromWall(Day, Plan.End, "Europe/Bratislava"), Venue: Plan.Venue, Lat: Plan.Point ? Math.round((Center.Lat + Plan.Point[0]) * 1000) / 1000 : null, Lng: Plan.Point ? Math.round((Center.Lng + Plan.Point[1]) * 1000) / 1000 : null, Capacity: Plan.Capacity, Recurrence: Kind, CreatedAt, UpdatedAt: CreatedAt, ...Plan.Set })))
			.returning({ Id: Tables.Events.Id });
		if (Rows.length > 1) await Db.update(Tables.Events).set({ SeriesId: crypto.randomUUID() }).where(inArray(Tables.Events.Id, Rows.map((Row) => Row.Id)));
		const Crowd = Shared.Extras.slice(8, Plan.Community === "building" ? 30 : 60).filter((_Id, Index) => (Index * 7 + Position) % 3 !== 0).slice(0, Plan.Crowd ?? 0);
		const Going = [OrganizerId, ...(Plan.Going ?? []).map((Key) => Shared.People[Key]), ...Crowd].slice(0, Plan.Capacity ?? 1000);
		for (const [Step, Row] of Rows.entries()) {
			const People = Step === 0 ? Going : Step < 4 ? Going.slice(0, 2) : [OrganizerId];
			await Db.insert(Tables.EventAttendees).values([
				...People.map((UserId, Index) => ({ EventId: Row.Id, UserId, Status: "going" as const, CreatedAt: new Date(CreatedAt.getTime() + Index * 900_000), RemindedAt: new Date(), CheckedInAt: Plan.Day < 0 && Index % 5 !== 4 ? Ago(-Plan.Day * 24) : null })),
				...(Step === 0 ? (Plan.Maybe ?? []) : []).map((Key) => ({ EventId: Row.Id, UserId: Shared.People[Key], Status: "maybe" as const, CreatedAt, RemindedAt: new Date() })),
			]);
		}
		const Comments = Plan.Comments ?? [];
		const [Post] = await Db.insert(Tables.Posts).values({ CommunityId, AuthorId: OrganizerId, Category: "event", Title: Plan.Title, Body: Plan.Description, Area: Plan.Venue, Language: Plan.Language ?? "en", IsOfficial: Plan.Set?.IsOfficial ?? false, EventId: Rows[0]!.Id, PublishAt: CreatedAt, NotifiedAt: CreatedAt, CreatedAt, LastActivityAt: CreatedAt, CommentCount: Comments.length }).returning({ Id: Tables.Posts.Id });
		await Db.insert(Tables.PostFollows).values({ PostId: Post!.Id, UserId: OrganizerId });
		if (Comments.length > 0) await Db.insert(Tables.Comments).values(Comments.map(([Key, Body], Index) => ({ PostId: Post!.Id, AuthorId: Shared.People[Key], Body, CreatedAt: new Date(CreatedAt.getTime() + (Index + 1) * 5_400_000) })));
	}

	const [Laundry, Room] = await Db.insert(Tables.Facilities)
		.values([
			{ CommunityId: Shared.Communities.building, Name: "Laundry room", Description: "Two washing machines and a dryer in the basement. Your chip opens the door. Please empty the filter when you finish.", OpenHour: 7, CloseHour: 21, SlotMinutes: 120, MaxDaysAhead: 14, MaxActive: 2 },
			{ CommunityId: Shared.Communities.building, Name: "Common room", Description: "Ground floor, up to 25 people, with a small kitchen. Quiet from 22:00. Take your rubbish with you.", OpenHour: 9, CloseHour: 22, SlotMinutes: 60, MaxDaysAhead: 30, MaxActive: 3 },
		])
		.returning({ Id: Tables.Facilities.Id });
	const Booked: [string, PersonKey | number, number, string, string][] = [
		[Laundry!.Id, "martin", 1, "17:00", "19:00"],
		[Laundry!.Id, 9, 1, "07:00", "09:00"],
		[Laundry!.Id, "zuzana", 1, "09:00", "11:00"],
		[Laundry!.Id, 14, 2, "15:00", "17:00"],
		[Laundry!.Id, 11, 2, "19:00", "21:00"],
		[Laundry!.Id, "katarina", 3, "11:00", "13:00"],
		[Room!.Id, "lucia", 5, "18:00", "19:00"],
		[Room!.Id, "zuzana", 10, "15:00", "16:00"],
		[Room!.Id, "zuzana", 10, "16:00", "17:00"],
		[Room!.Id, "martin", 4, "19:00", "20:00"],
	];
	await Db.insert(Tables.FacilityBookings).values(Booked.map(([FacilityId, Who, Day, Start, End]) => ({ FacilityId, UserId: typeof Who === "number" ? Shared.Extras[Who]! : Shared.People[Who], StartsAt: FromWall(AddDays(Now, Day), Start, "Europe/Bratislava"), EndsAt: FromWall(AddDays(Now, Day), End, "Europe/Bratislava") })));
	const [Bikes] = await Db.select({ Id: Tables.Events.Id }).from(Tables.Events).where(and(eq(Tables.Events.Title, "Fix your bike together"), eq(Tables.Events.CommunityId, Shared.Communities.district)));
	await Db.insert(Tables.SavedItems).values({ UserId: Shared.People.martin, EventId: Bikes!.Id });
}
