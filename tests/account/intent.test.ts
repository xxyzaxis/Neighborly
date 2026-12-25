import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { SafeNext, WithNext } from "@/features/account/next";
import { Db, Tables } from "@/server/db";
import { FollowIntent, ReadIntent } from "@/server/services/intent";

import { MakeCommunity, MakeUser } from "../support/factory";

async function MakeEvent(Privacy: "public" | "private" | "invite", Visibility: "public" | "community" = "public") {
	const Community = await MakeCommunity({ Privacy, Name: `Place ${crypto.randomUUID()}` });
	const [Event] = await Db.insert(Tables.Events).values({ CommunityId: Community.Id, Title: "Picnic", Visibility, StartsAt: new Date(Date.now() + 86_400_000), EndsAt: new Date(Date.now() + 90_000_000) }).returning();
	return { Community, Next: `/e/${Event!.Id}?join=1`, Id: Event!.Id };
}

const Status = async (UserId: string, CommunityId: string) => (await Db.select().from(Tables.Memberships).where(and(eq(Tables.Memberships.UserId, UserId), eq(Tables.Memberships.CommunityId, CommunityId))))[0]?.Status ?? null;

describe("joining from a public event", () => {
	it("keeps the event through sign-in and registration, joins, and returns to it", async () => {
		const { Community, Next, Id } = await MakeEvent("public");
		expect(SafeNext(Next)).toBe(Next);
		expect(new URL(WithNext("/onboarding", Next), "http://x.test").searchParams.get("next")).toBe(Next);
		expect(await ReadIntent(null, Next, "test")).toEqual({ Name: Community.Name, NeedsApproval: false });
		const Person = await MakeUser();
		expect(await FollowIntent(Person, Next)).toBe(`/events/${Id}`);
		expect(await FollowIntent(Person, Next)).toBe(`/events/${Id}`);
		expect(await Status(Person.Id, Community.Id)).toBe("active");
	});

	it("asks where the community approves people, and returns to the public page", async () => {
		const { Community, Next, Id } = await MakeEvent("private");
		const Person = await MakeUser();
		expect(await ReadIntent(null, Next, "test")).toMatchObject({ NeedsApproval: true });
		expect(await FollowIntent(Person, Next)).toBe(`/e/${Id}`);
		expect(await Status(Person.Id, Community.Id)).toBe("pending");
	});

	it("does not open an invite-only community or an event that is not public", async () => {
		for (const Made of [await MakeEvent("invite"), await MakeEvent("public", "community")]) {
			const Person = await MakeUser();
			expect(await ReadIntent(null, Made.Next, "test")).toBeNull();
			expect(await FollowIntent(Person, Made.Next)).toBe(`/e/${Made.Id}`);
			expect(await Status(Person.Id, Made.Community.Id)).toBeNull();
		}
	});
});
