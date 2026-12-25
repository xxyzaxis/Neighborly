import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { Db, Tables } from "@/server/db";
import { ExploreCommunities, FindNearestPlace, GetPublicCommunity, ListNearbyCommunities, SearchPlaces, SetPlace } from "@/server/services/places";
import { LoadViewer } from "@/server/session";

import { MakeCommunity, MakeMember, MakeUser } from "../support/factory";

beforeAll(async () => {
	const Rows = readFileSync("scripts/data/places-sk.tsv", "utf8").trim().split("\n").map((Line) => Line.split("\t"));
	for (let Start = 0; Start < Rows.length; Start += 1000) await Db.insert(Tables.Places).values(Rows.slice(Start, Start + 1000).map(([Name, Region, PostalCode, Lat, Lng]) => ({ Name: Name!, Region: Region!, PostalCode: PostalCode!, Lat: Number(Lat), Lng: Number(Lng) }))).onConflictDoNothing();
});

describe("finding a place", () => {
	it("ignores accents and case, finds parts of names, and forgives a typo", async () => {
		expect((await SearchPlaces("ruzinov"))[0]?.Name).toBe("Bratislava-Ružinov");
		expect((await SearchPlaces("KOŠICE JUH"))[0]?.Name).toBe("Košice-Juh");
		expect((await SearchPlaces("banska stiav"))[0]?.Name).toBe("Banská Štiavnica");
		expect((await SearchPlaces("Petrzlka")).map((Row) => Row.Name)).toContain("Bratislava-Petržalka");
		expect((await SearchPlaces("bratislava")).every((Row) => Row.Name.startsWith("Bratislava") && !/\d/.test(Row.Name))).toBe(true);
	});

	it("finds postal codes with or without a space and survives odd input", async () => {
		expect((await SearchPlaces("821 05"))[0]).toMatchObject({ Name: "Bratislava-Ružinov", PostalCode: "821 05" });
		expect((await SearchPlaces("82105"))[0]).toMatchObject({ PostalCode: "821 05" });
		for (const Odd of ["", "a", "%", "%%__", "'; drop table places; --", "🙂🙂"]) expect((await SearchPlaces(Odd)).length).toBeLessThanOrEqual(8);
		expect(await SearchPlaces("%%")).toEqual([]);
	});

	it("turns a position into a place without keeping the position", async () => {
		const Person = await MakeUser();
		expect((await FindNearestPlace(Person, { Lat: 48.7213, Lng: 21.2581 })).Name).toMatch(/^Košice/);
		await expect(FindNearestPlace(Person, { Lat: 51.5, Lng: -0.12 })).rejects.toThrow("Slovakia");
		await expect(FindNearestPlace(Person, { Lat: 999, Lng: 0 })).rejects.toThrow();
		const [Profile] = await Db.select().from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Person.Id));
		expect(JSON.stringify({ ...Profile, CreatedAt: null, OnboardedAt: null })).not.toMatch(/48\.7|21\.2/);
	});
});

describe("communities nearby", () => {
	it("lists open and private ones, never invite-only, deleted, or banned", async () => {
		const [Place] = await SearchPlaces("Banská Štiavnica");
		const Make = (Name: string, Overrides = {}) => MakeCommunity({ Name, PlaceId: Place!.Id, ...Overrides });
		await Make("Open");
		await Make("Private", { Privacy: "private" });
		await Make("Hidden", { Privacy: "invite" });
		await Make("Gone", { DeletedAt: new Date() });
		const Banned = await Make("Banned");
		const Person = await MakeMember(Banned.Id, "member", { Status: "banned" });
		await SetPlace(Person, Place!.Id);
		expect((await LoadViewer(Person.Id))?.PlaceId).toBe(Place!.Id);
		expect((await ListNearbyCommunities(Person, Place!.Id)).map((Row) => Row.Name).sort()).toEqual(["Open", "Private"]);
		expect((await ExploreCommunities({ PlaceId: Place!.Id })).Rows.map((Row) => Row.Name).sort()).toEqual(["Banned", "Open"]);
	});

	it("gives a public page only to public communities and lists only public events", async () => {
		const Open = await MakeCommunity({ Name: "Open", Privacy: "public" });
		const Closed = await MakeCommunity({ Privacy: "private" });
		const Times = { StartsAt: new Date(Date.now() + 86_400_000), EndsAt: new Date(Date.now() + 90_000_000) };
		await Db.insert(Tables.Events).values([{ CommunityId: Open.Id, Title: "Fair", Visibility: "public", ...Times }, { CommunityId: Open.Id, Title: "Members night", ...Times }]);
		expect((await GetPublicCommunity(Open.Slug))?.Events.map((Row) => Row.Title)).toEqual(["Fair"]);
		expect(await GetPublicCommunity(Closed.Slug)).toBeNull();
	});
});
