import "server-only";

import { eq } from "drizzle-orm";

import type { PostCategory } from "@/lib/catalog";

import { Tables, type Transaction } from "../db";
import type { Viewer } from "../session";
import { CheckPostClaim } from "./flagging";

type Companion = { CommunityId: string; Category: PostCategory; Title: string; Body: string; Area?: string; IsOfficial?: boolean; MediaIds?: string[] } & Partial<Record<"EventId" | "ListingId" | "HelpRequestId" | "PollId" | "IssueId" | "LostItemId", string>>;

export async function CreateCompanionPost(Connection: Transaction, Actor: Viewer, Input: Companion) {
	const { MediaIds = [], ...Fields } = Input;
	const [Post] = await Connection.insert(Tables.Posts).values({ ...Fields, AuthorId: Actor.Id, Language: Actor.Language, NotifiedAt: new Date() }).returning();
	if (MediaIds.length > 0) await Connection.insert(Tables.PostMedia).values(MediaIds.map((MediaId, Position) => ({ PostId: Post!.Id, MediaId, Position })));
	await Connection.insert(Tables.PostFollows).values({ PostId: Post!.Id, UserId: Actor.Id });
	await CheckPostClaim(Post!.Id, Connection);
	return Post!;
}

export async function UpdateCompanionPost(Connection: Transaction, Link: Partial<Record<"EventId" | "ListingId" | "HelpRequestId" | "IssueId" | "LostItemId", string>>, Changes: Partial<Pick<typeof Tables.Posts.$inferInsert, "Title" | "Body" | "Area" | "RemovedAt" | "DeletedAt">>) {
	const [Name, Id] = Object.entries(Link)[0] as ["EventId", string];
	const Changed = await Connection.update(Tables.Posts).set({ ...Changes, EditedAt: new Date() }).where(eq(Tables.Posts[Name], Id)).returning({ Id: Tables.Posts.Id });
	for (const Post of Changed) await CheckPostClaim(Post.Id, Connection);
}
