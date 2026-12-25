import { eq } from "drizzle-orm";

import { Db, Tables } from "@/server/db";
import type { Role } from "@/server/permissions";
import { LoadViewer, type Viewer } from "@/server/session";

let Sequence = 0;
const Unique = () => `${Date.now().toString(36)}${(Sequence++).toString(36)}`;

export async function MakeUser(Overrides: { Name?: string; EmailVerified?: boolean; Profile?: Partial<typeof Tables.Profiles.$inferInsert> } = {}): Promise<Viewer> {
	const Id = `user-${Unique()}`;
	await Db.insert(Tables.user).values({ id: Id, name: Overrides.Name ?? "Test Person", email: `${Id}@example.test`, emailVerified: Overrides.EmailVerified ?? true });
	await Db.insert(Tables.Profiles).values({ UserId: Id, OnboardedAt: new Date(), ...Overrides.Profile });
	return (await LoadViewer(Id))!;
}

export async function MakeCommunity(Overrides: Partial<typeof Tables.Communities.$inferInsert> = {}) {
	const Slug = `community-${Unique()}`;
	const [Row] = await Db.insert(Tables.Communities).values({ Slug, Name: Slug, Kind: "building", ...Overrides }).returning();
	return Row!;
}

export async function Join(Person: Viewer, CommunityId: string, Role: Role = "member", Overrides: Partial<typeof Tables.Memberships.$inferInsert> = {}) {
	await Db.insert(Tables.Memberships).values({ CommunityId, UserId: Person.Id, Role, ...Overrides });
	return Person;
}

export async function MakeMember(CommunityId: string, Role: Role = "member", Overrides: Partial<typeof Tables.Memberships.$inferInsert> = {}) {
	return Join(await MakeUser(), CommunityId, Role, Overrides);
}

export async function MakePost(Author: Viewer, CommunityId: string, Overrides: Partial<typeof Tables.Posts.$inferInsert> = {}) {
	const [Row] = await Db.insert(Tables.Posts).values({ AuthorId: Author.Id, CommunityId, Body: "Hello neighbors", ...Overrides }).returning();
	return Row!;
}

export async function Reload<Table extends { Id: string }>(Name: "Posts" | "Events" | "Listings" | "HelpRequests" | "Comments" | "Reports", Id: string) {
	const Source = Tables[Name];
	const [Row] = await Db.select().from(Source).where(eq(Source.Id, Id));
	return Row as unknown as Table;
}
