import type { Hours } from "@/features/business/hours";
import { AddDays, Today } from "@/lib/zoned";
import { Db, Tables } from "@/server/db";

import { Ago, Center, SeedImage, type Context, type PersonKey } from "./context";

const Week = (Weekdays: [string, string], Saturday?: [string, string], Sunday?: [string, string]): Hours => {
	const Day = (Pair?: [string, string]) => (Pair ? { Open: Pair[0], Close: Pair[1] } : null);
	return { "1": Day(Weekdays), "2": Day(Weekdays), "3": Day(Weekdays), "4": Day(Weekdays), "5": Day(Weekdays), "6": Day(Saturday), "7": Day(Sunday) };
};

type Entry = Partial<typeof Tables.Businesses.$inferInsert> & { Slug: string; Name: string; Category: string; At?: [number, number]; Owner?: PersonKey; Cover?: string; Photos?: string[]; Services?: [string, string, string?][]; Updates?: [number, string][]; Reviews?: [PersonKey | number, number, number, string, string?][]; IsPro?: boolean };

const Entries: Entry[] = [
	{
		Slug: "kaviaren-stvrt", Name: "Kaviareň Štvrť", Category: "food", Owner: "eva", IsPro: true, At: [0.0011, -0.0016], Address: "Lipová 3", Phone: "+421 900 000 101", Email: "ahoj@stvrt.example", Website: "https://stvrt.example",
		Description: "A small corner café with house-baked cakes, filter coffee, and a shelf of books to swap. Dogs are welcome, and there is a play corner by the window.\n\nMáme aj bezlepkové koláče, stačí sa opýtať.",
		Hours: { ...Week(["07:30", "19:00"], ["08:30", "20:00"], ["09:00", "17:00"]), "5": { Open: "07:30", Close: "00:30" } },
		Cover: "business-cafe.webp", Photos: ["business-coffee.webp", "business-bakery.webp"],
		Services: [["Filter coffee", "€2.60", "A different roast every week"], ["Cake of the day", "€3.80", "Usually gone by four"], ["Breakfast plate", "€7.50", "Until 11:00, on Sundays until 13:00"], ["Table for a group", "free", "Up to 12 people. Write a day ahead."]],
		Updates: [[20, "Friday evenings are longer again. This week we stay open until half past midnight, with board games on every table."], [150, "Od pondelka pečieme slivkový koláč. Slivky sú zo záhrady pána Jozefa."]],
		Reviews: [["zuzana", 5, 60, "The play corner buys me a whole hot coffee. That is rare.", "Come any time. The crayons are new since Monday."], ["martin", 5, 130, "First place where someone learned my name after I moved in."], ["katarina", 5, 300, "Water bowl for Bruno without asking. Plum cake is worth the walk."], ["adam", 4, 420, "Great coffee, few tables after nine on a Saturday."], [3, 4, 700, "Dobrá káva, milá obsluha. Cez víkend býva plno."], [11, 5, 900, ""]],
	},
	{
		Slug: "milan-elektro", Name: "Elektro Ďurica", Category: "electrical", Owner: "milan", ServiceArea: "Ružinov and Nové Mesto", Phone: "+421 900 000 102",
		Description: "Repairs, new sockets and lights, old fuse boxes replaced. I give you the price before I start and clean up before I leave.",
		Hours: Week(["08:00", "17:00"]), Cover: "business-electric.webp",
		Services: [["Call-out and first half hour", "€25"], ["New socket or switch", "from €18", "Material not included"], ["Fuse box replacement", "by agreement", "With inspection report"]],
		Reviews: [["lucia", 5, 200, "Fixed the hallway lights the same afternoon and explained what had failed.", "Thank you. The timer should last ten years now."], ["jozef", 5, 800, "Poctivá robota za rozumnú cenu."], [7, 4, 1100, "Arrived an hour late, but called ahead. Good work."]],
	},
	{
		Slug: "bicykle-pri-trati", Name: "Bicykle pri trati", Category: "repair", At: [-0.0024, 0.0031], Address: "Traťová 18", Phone: "+421 900 000 103", Website: "https://pritrati.example",
		Description: "Bike service without an appointment for small things. Punctures while you wait, full service in two days.",
		Hours: Object.fromEntries(Object.entries(Week(["10:00", "18:00"], ["09:00", "13:00"])).map(([Day, Value]) => [Day, Number(Day) < 6 ? [{ Open: "10:00", Close: "12:30" }, { Open: "13:30", Close: "18:00" }] : Value])),
		HourExceptions: [{ From: AddDays(Today(), 20), To: AddDays(Today(), 27), Note: "Vacation", Hours: [] }],
		Cover: "business-bikes.webp",
		Services: [["Puncture repair", "€9"], ["Full service", "€55", "Brakes, gears, bearings, wash"]],
		Reviews: [["tomas", 5, 90, "They let me watch and told me what I had been doing wrong with my gears."], ["adam", 5, 500, "Wheel trued in twenty minutes before a race."], [15, 3, 1000, "Good repair, but it took a week instead of two days."]],
	},
	{
		Slug: "pekaren-u-zrnka", Name: "Pekáreň U zrnka", Category: "grocery", At: [0.0027, 0.0022], Address: "Jaseňová 21", Phone: "+421 900 000 104",
		Description: "Sourdough, rolls, and poppy seed strudel. Baked on site from four in the morning.",
		Hours: Week(["06:00", "14:00"], ["06:30", "12:00"]), Cover: "business-bakery.webp",
		Reviews: [["nina", 5, 240, "The rye loaf keeps for five days. Go before eight."], ["hana", 5, 600, "They saved forty rolls for our cleanup volunteers."], [20, 4, 1300, ""], [22, 5, 1500, "Najlepší makovník v okolí."]],
	},
	{
		Slug: "salon-klbko", Name: "Salón Klbko", Category: "hair", At: [0.0003, 0.0038], Address: "Topoľová 7", Phone: "+421 900 000 105",
		Description: "Cuts and color for adults and patient cuts for children. Book by phone.",
		Hours: { ...Week(["09:00", "18:00"], ["08:00", "12:00"]), "1": null }, Cover: "business-hair.webp",
		Services: [["Women's cut", "from €28"], ["Men's cut", "€16"], ["Children's cut", "€12"]],
		Reviews: [["zuzana", 4, 310, "Calm with both kids. Parking is the hard part."], [25, 5, 760, "Finally someone who understands curly hair."]],
	},
	{
		Slug: "labka-a-spol", Name: "Labka a spol.", Category: "pets", At: [-0.0031, -0.0024], Address: "Parková 2", Website: "https://labka.example",
		Description: "Grooming, nail trims, and food by weight. Nervous dogs get the quiet slot at the end of the day.",
		Hours: Week(["09:00", "17:30"], ["09:00", "12:00"]), Cover: "business-pets.webp",
		Reviews: [["katarina", 5, 170, "Bruno hates everyone who touches his paws. He tolerates them."], [30, 4, 820, ""]],
	},
	{
		Slug: "stvorlistok-kvety", Name: "Štvorlístok kvety", Category: "other", At: [0.0019, -0.0041], Address: "Lipová 28", Phone: "+421 900 000 106",
		Description: "Cut flowers, pots, and seedlings in spring. They will repot your plants if you bring them in.",
		Hours: Week(["08:00", "18:00"], ["08:00", "13:00"], ["09:00", "11:00"]),
		Reviews: [["hana", 5, 450, "Tomato seedlings that survive a balcony."], [33, 5, 1250, ""]],
	},
	{ Slug: "instalater-kvapka", Name: "Inštalatérstvo Kvapka", Category: "plumbing", ServiceArea: "All of Bratislava", Phone: "+421 900 000 107", Description: "Leaks, blocked drains, boilers. Emergency visits in the evening for an extra fee.", Hours: Week(["07:00", "20:00"], ["08:00", "14:00"]), Reviews: [["martin", 4, 380, "Came within two hours when the kitchen flooded. The evening fee is real, ask first."], [36, 5, 990, "Rýchly a čistý."], [37, 2, 1400, "Had to come back twice for the same leak."]] },
	{ Slug: "studio-rovnovaha", Name: "Štúdio Rovnováha", Category: "fitness", At: [-0.0008, 0.0052], Address: "Topoľová 31", Website: "https://rovnovaha.example", Description: "Yoga and back classes in small groups. The first class costs nothing.", Hours: { ...Week(["16:00", "21:00"], ["09:00", "12:00"]), "3": { Open: "07:00", Close: "21:00" } }, Cover: "business-yoga.webp", Services: [["Single class", "€9"], ["Ten classes", "€75"]], Reviews: [["nina", 5, 510, "My back survived the school year."], [40, 4, 1200, ""]] },
	{ Slug: "lekaren-pri-parku", Name: "Lekáreň pri parku", Category: "health", At: [-0.0042, 0.0006], Address: "Parková 11", Phone: "+421 900 000 108", Description: "Pharmacy with blood pressure checks and a delivery round for people who cannot get out.", Hours: Week(["07:30", "18:30"], ["08:00", "12:00"]), Reviews: [["jozef", 5, 260, "Prinesú lieky až domov, keď je poľadovica."], [42, 4, 1600, ""]] },
	{ Slug: "doucovanie-odmocnina", Name: "Doučovanie Odmocnina", Category: "education", ServiceArea: "Ružinov, or online", Website: "https://odmocnina.example", Description: "Math and physics for ages 10 to 19. Small groups before exams.", Hours: Week(["14:00", "19:00"]), Services: [["One lesson, 60 minutes", "€18"]], Reviews: [["zuzana", 5, 700, "Patient, and they send a short note after each lesson."]] },
	{ Slug: "detsky-klub-gombik", Name: "Detský klub Gombík", Category: "childcare", At: [0.0042, 0.0009], Address: "Jaseňová 40", Phone: "+421 900 000 109", Description: "Half-day care for ages 2 to 5, with a garden. Morning places fill up in August.", Hours: Week(["07:00", "16:30"]), Reviews: [[45, 5, 540, "Our son asks to go on Saturdays too."], [46, 4, 1100, ""]] },
	{ Slug: "bistro-nocna-linka", Name: "Bistro Nočná linka", Category: "food", At: [-0.0014, -0.0049], Address: "Električková 5", Phone: "+421 900 000 110", Description: "Soup, dumplings, and late sandwiches by the last tram stop.", Hours: Week(["17:00", "02:00"], ["17:00", "04:00"], ["17:00", "00:00"]), Reviews: [["tomas", 4, 220, "Garlic soup after a late shift. Cash was easier than the card reader."], [50, 3, 640, "Good food, loud on Fridays."]] },
	{ Slug: "opravovna-iskra", Name: "Opravovňa Iskra", Category: "repair", At: [0.0035, -0.0021], Address: "Lipová 44", Phone: "+421 900 000 111", Description: "Toasters, radios, lamps, and vacuum cleaners. If it is not worth fixing, they say so.", Hours: Week(["09:00", "16:00"]), Reviews: [["jozef", 5, 1000, "Rádio z roku 1974 hrá ako nové."]] },
];

export async function Seed(Shared: Context) {
	const { People, Extras, Communities } = Shared;
	const PersonId = (Key: PersonKey | number) => (typeof Key === "number" ? Extras[Key]! : People[Key]);
	const Ids: Record<string, string> = {};
	for (const Item of Entries) {
		const { At, Owner, Cover, Photos = [], Services = [], Updates = [], Reviews = [], IsPro, ...Fields } = Item;
		const Uploader = Owner ? People[Owner] : People.hana;
		const CoverId = Cover ? await SeedImage(Cover, Uploader, "public", null) : null;
		const [Created] = await Db.insert(Tables.Businesses).values({
			...Fields, CoverId, PlaceId: Shared.PlaceId, OwnerId: Owner ? People[Owner] : null, AddedBy: Uploader, VerifiedAt: Owner ? Ago(900) : null, CreatedAt: Ago(1700),
			Lat: At ? Center.Lat + At[0] : null, Lng: At ? Center.Lng + At[1] : null,
			RatingSum: Reviews.reduce((Sum, Review) => Sum + Review[1], 0), RatingCount: Reviews.length,
		}).returning();
		const BusinessId = Created!.Id;
		Ids[Item.Slug] = BusinessId;
		for (const [Position, File] of Photos.entries()) await Db.insert(Tables.BusinessMedia).values({ BusinessId, MediaId: await SeedImage(File, Uploader, "public", null), Position });
		if (Services.length > 0) await Db.insert(Tables.BusinessServices).values(Services.map(([Name, PriceLabel, Description = ""], Position) => ({ BusinessId, Name, PriceLabel, Description, Position })));
		if (Updates.length > 0) await Db.insert(Tables.BusinessUpdates).values(Updates.map(([Hours, Body]) => ({ BusinessId, Body, CreatedAt: Ago(Hours) })));
		if (Reviews.length > 0) await Db.insert(Tables.BusinessReviews).values(Reviews.map(([Author, Rating, Hours, Body, Reply]) => ({ BusinessId, AuthorId: PersonId(Author), Rating, Body, CreatedAt: Ago(Hours), Reply: Reply ?? null, RepliedAt: Reply ? Ago(Hours - 10) : null })));
		await Db.insert(Tables.BusinessStats).values(Array.from({ length: 60 }, (_Unused, Back) => {
			const Rhythm = (Math.sin(Back * 1.7) + 1.6) * (IsPro ? 7 : 2) * (Back < 30 ? 1.25 : 1);
			return { BusinessId, Day: new Date(Date.now() - Back * 86_400_000).toISOString().slice(0, 10), Views: Math.round(Rhythm), Contacts: Math.round(Rhythm / 9), Clicks: Math.round(Rhythm / 6) };
		}));
		if (IsPro) await Db.insert(Tables.Subscriptions).values({ BusinessId, Plan: "business_pro", Status: "active", CurrentPeriodEnd: new Date(Date.now() + 20 * 86_400_000), BilledBy: Uploader }).onConflictDoNothing();
	}
	await Db.insert(Tables.Sponsorships).values([
		{ BusinessId: Ids["kaviaren-stvrt"]!, CommunityId: Communities.district, Title: "Board games until half past midnight", Body: "Every Friday at Kaviareň Štvrť. Bring your own game or borrow one of ours.", Status: "approved", PaidAt: Ago(80), StartsAt: Ago(72), EndsAt: Ago(-600), Impressions: 214, Clicks: 19, CreatedAt: Ago(140) },
		{ BusinessId: Ids["milan-elektro"]!, CommunityId: Communities.district, Title: "Free check of old fuse boxes", Body: "In January, for homes built before 1990.", StartsAt: Ago(-240), EndsAt: Ago(-912), CreatedAt: Ago(12) },
	]);
	await Db.insert(Tables.BusinessClaims).values([
		{ BusinessId: Ids["bicykle-pri-trati"]!, UserId: Extras[16]!, Evidence: "I opened the shop in 2019 and still run it. Our website lists me under Contact, and I can answer the shop phone during opening hours.", CreatedAt: Ago(30) },
		{ BusinessId: Ids["salon-klbko"]!, UserId: Extras[26]!, Evidence: "I rent the second chair in the salon and take care of the bookings.", CreatedAt: Ago(6) },
	]);
	await Db.insert(Tables.SavedItems).values([{ UserId: People.martin, BusinessId: Ids["kaviaren-stvrt"]! }, { UserId: People.zuzana, BusinessId: Ids["detsky-klub-gombik"]! }]);
}
