import "../env";

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";

import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";

import { Ago, Center, type CommunityKey, type Context, type PersonKey } from "./context";

if (!Env.DEMO_MODE) throw new Error("Refusing to seed: DEMO_MODE is not true. Demo data never belongs in production.");
execSync("npm run -s places", { stdio: "inherit" });

const Password = await hashPassword("neighborly-demo");
const [Place] = await Db.select().from(Tables.Places).where(and(eq(Tables.Places.Name, "Bratislava-Ružinov"), eq(Tables.Places.PostalCode, "821 05")));

async function AddPerson(Id: string, Name: string, Email: string, Profile: Partial<typeof Tables.Profiles.$inferInsert>) {
	await Db.insert(Tables.user).values({ id: Id, name: Name, email: Email, emailVerified: true });
	await Db.insert(Tables.account).values({ id: `account-${Id}`, accountId: Id, providerId: "credential", userId: Id, password: Password });
	await Db.insert(Tables.Profiles).values({ UserId: Id, OnboardedAt: Ago(2000), PlaceId: Place!.Id, CreatedAt: Ago(2400), LastSeenAt: Ago(Math.random() * 100), ...Profile });
	return Id;
}

const Cast: [PersonKey, string, Partial<typeof Tables.Profiles.$inferInsert>][] = [
	["lucia", "Lucia Kováčová", { Bio: "I look after Lipová 12. Write to me about anything in the building.", Interests: ["events", "helping"] }],
	["martin", "Martin Hudák", { Bio: "Moved here in spring. Still finding out where everything is.", Interests: ["events", "second_hand"] }],
	["zuzana", "Zuzana Benková", { Bio: "Two kids, one allotment, never enough time.", Interests: ["families", "gardening", "second_hand"] }],
	["jozef", "Jozef Baláž", { Language: "sk", Bio: "Bývam tu od roku 1978. Rád opravím, čo sa dá.", Interests: ["gardening", "helping"] }],
	["eva", "Eva Horváthová", { Language: "sk", Bio: "Kaviareň Štvrť na rohu. Zastavte sa na kávu.", Interests: ["businesses", "events"] }],
	["tomas", "Tomáš Varga", { Bio: "Student, cyclist, fixer of bikes.", Interests: ["sports", "second_hand"] }],
	["hana", "Hana Nováková", { Bio: "Organizing the spring cleanup. Come along.", Interests: ["events", "helping", "gardening"] }],
	["peter", "Peter Šimko", { Bio: "", Interests: [], ShowPosts: false, ShowListings: false, AllowMessages: "nobody", Digest: "off" }],
	["katarina", "Katarína Mrázová", { Bio: "Dog person. The dog is Bruno.", Interests: ["pets", "events"] }],
	["adam", "Adam Oravec", { Bio: "Runs the Tuesday running group.", Interests: ["sports", "events"] }],
	["nina", "Nina Kollárová", { Bio: "Teacher. Happy to help with math homework.", Interests: ["families", "helping"] }],
	["milan", "Milan Ďurica", { Bio: "Electrician, thirty years in the trade.", Interests: ["businesses", "helping"] }],
	["admin", "Platform Admin", { PlatformRole: "admin", Bio: "" }],
];
const People = Object.fromEntries(await Promise.all(Cast.map(async ([Key, Name, Profile]) => [Key, await AddPerson(`demo-${Key}`, Name, `${Key}@demo.neighborly.test`, Profile)]))) as Context["People"];

const FirstNames = ["Anna", "Michal", "Jana", "Pavol", "Mária", "Juraj", "Simona", "Filip", "Barbora", "Marek", "Veronika", "Dušan", "Ivana", "Samuel"];
const LastNames = ["Poláková", "Urban", "Tóthová", "Greguš", "Lacková", "Bartoš", "Vlčková", "Kráľ", "Sedláková", "Hruška", "Rusnáková", "Fiala"];
const Extras: string[] = [];
for (let Position = 0; Position < 60; Position++) Extras.push(await AddPerson(`demo-resident-${Position}`, `${FirstNames[Position % 14]} ${LastNames[(Position * 5) % 12]}`, `resident${Position}@demo.neighborly.test`, { CreatedAt: Ago(2400 - Position * 35) }));

const Definitions: [CommunityKey, typeof Tables.Communities.$inferInsert][] = [
	["town", { Slug: "lipova-town-office", Name: "Lipová Town Office", Kind: "municipality", Privacy: "public", Description: "Official information from the (fictional) Lipová town office.", VerifiedAt: Ago(2300), Accent: "sky" }],
	["district", { Slug: "lipova-district", Name: "Lipová District", Kind: "neighborhood", Privacy: "public", Description: "Everyone between the park, the tram line, and the school. A demo neighborhood.", WelcomeMessage: "Welcome to Lipová. Say hello, look through the events, and ask anything.", Rules: "Be kind and use your real name.\nKeep it local.\nOne listing per item.\nNo private addresses in public posts." }],
	["building", { Slug: "lipova-12", Name: "Lipová 12", Kind: "building", Privacy: "private", RequiresVerification: false, Description: "The residents of Lipová 12: 48 flats, one elevator, one good courtyard.", WelcomeMessage: "Good to have you here. Building notices are pinned at the top.", Rules: "Respect quiet hours.\nReport faults here, not in the elevator.", Accent: "clay" }],
	["building2", { Slug: "jasenova-4", Name: "Jaseňová 4", Kind: "building", Privacy: "invite", Description: "Residents of Jaseňová 4." }],
	["parents", { Slug: "lipova-parents", Name: "Lipová Parents", Kind: "group", Privacy: "private", Topic: "families", Description: "Playgrounds, schools, hand-me-downs, and the occasional rescue.", Accent: "plum" }],
	["runners", { Slug: "tuesday-runners", Name: "Tuesday Runners", Kind: "group", Privacy: "public", Topic: "sports", Description: "Easy 5 km every Tuesday evening. All speeds." }],
];
const Communities = {} as Context["Communities"];
for (const [Key, Values] of Definitions) {
	const [Row] = await Db.insert(Tables.Communities).values({ ...Values, PlaceId: Place!.Id, Lat: Center.Lat, Lng: Center.Lng, CreatedAt: Ago(2350), ParentId: ["building", "building2", "parents", "runners"].includes(Key) ? Communities.district : null, CreatedBy: People.lucia }).returning();
	Communities[Key] = Row!.Id;
}

type Seat = [PersonKey, "member" | "moderator" | "admin" | "owner"];
const Seats: Record<CommunityKey, Seat[]> = {
	town: [["admin", "owner"], ["lucia", "member"], ["hana", "member"]],
	district: [["hana", "owner"], ["lucia", "admin"], ["milan", "moderator"], ...(["martin", "zuzana", "jozef", "eva", "tomas", "peter", "katarina", "adam", "nina"] as const).map((Key): Seat => [Key, "member"])],
	building: [["lucia", "owner"], ["jozef", "moderator"], ["martin", "member"], ["zuzana", "member"], ["peter", "member"], ["katarina", "member"]],
	building2: [["milan", "owner"], ["tomas", "member"]],
	parents: [["zuzana", "owner"], ["nina", "moderator"], ["katarina", "member"]],
	runners: [["adam", "owner"], ["tomas", "member"], ["martin", "member"], ["jozef", "member"]],
};
for (const [Key, List] of Object.entries(Seats) as [CommunityKey, Seat[]][]) await Db.insert(Tables.Memberships).values(List.map(([Person, Role], Position) => ({ CommunityId: Communities[Key], UserId: People[Person], Role, VerifiedAt: Key === "building" ? Ago(1900) : null, VerifiedMethod: Key === "building" ? "invitation" : null, CreatedAt: Ago(2300 - Position * 60) })));
await Db.insert(Tables.Memberships).values(Extras.map((UserId, Position) => ({ CommunityId: Communities.district, UserId, CreatedAt: Ago(2300 - Position * 36) })));
await Db.insert(Tables.Memberships).values(Extras.slice(0, 30).map((UserId, Position) => ({ CommunityId: Communities.building, UserId, Status: Position < 4 ? ("pending" as const) : ("active" as const), RequestNote: ["We moved in this month.", "I rent here since November. The owner is Mr. Kráľ.", "Moved in this month, second floor.", "I bought the flat in the fall and live here with my son."][Position] ?? "", VerifiedAt: Position % 3 ? Ago(900) : null, CreatedAt: Ago(Position < 4 ? 10 + Position * 9 : 2000 - Position * 60) })));
await Db.insert(Tables.Invitations).values([
	{ Code: "LIPOVA12", CommunityId: Communities.building, CreatedBy: People.lucia, Label: "Elevator poster", SkipsApproval: true },
	{ Code: "LIPOVA", CommunityId: Communities.district, CreatedBy: People.hana, Label: "District poster" },
]);

const Shared: Context = { People, Extras, Communities, PlaceId: Place!.Id };
for (const Area of ["feed", "events", "market", "business", "inbox", "community", "moderation", "platform"]) {
	if (!existsSync(`scripts/seed/${Area}.ts`)) continue;
	const { Seed } = (await import(`./${Area}.ts`)) as { Seed: (Shared: Context) => Promise<void> };
	await Seed(Shared);
	console.log(`Seeded ${Area}`);
}
console.log("Demo ready. Every demo account uses the password neighborly-demo, for example martin@demo.neighborly.test");
process.exit(0);
