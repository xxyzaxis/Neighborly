import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { PollView } from "@/features/feed/types";

import { Audit, Track } from "../audit";
import { Db, Tables, type Transaction } from "../db";
import { AppError } from "../errors";
import { RequireWriter } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";
import { FindPost } from "./posts";

const { Polls, PollOptions, PollVotes } = Tables;

export const PollInput = z.object({
	Options: z.array(z.string().trim().max(100, "Keep each answer under 100 characters.")).max(10, "Add up to 10 answers."),
	Multiple: z.boolean().default(false),
	VerifiedOnly: z.boolean().default(false),
	ClosesAt: z.union([z.date(), z.iso.datetime()]).transform((Value) => new Date(Value)),
});

export async function CreatePollRows(Connection: Transaction, CommunityId: string, Question: string, Input: z.output<typeof PollInput>) {
	const Labels = Input.Options.filter(Boolean);
	if (Labels.length < 2) throw new AppError("Add at least two answers.", "invalid", "Poll");
	if (new Set(Labels.map((Label) => Label.toLowerCase())).size !== Labels.length) throw new AppError("Two of the answers are the same.", "invalid", "Poll");
	if (Input.ClosesAt.getTime() < Date.now() + 600_000) throw new AppError("Give people at least ten minutes to vote.", "invalid", "ClosesAt");
	if (Input.ClosesAt.getTime() > Date.now() + 90 * 86_400_000) throw new AppError("A poll can stay open for up to 90 days.", "invalid", "ClosesAt");
	const [Poll] = await Connection.insert(Polls).values({ CommunityId, Question, Multiple: Input.Multiple, VerifiedOnly: Input.VerifiedOnly, ClosesAt: Input.ClosesAt }).returning();
	await Connection.insert(PollOptions).values(Labels.map((Label, Position) => ({ PollId: Poll!.Id, Label, Position })));
	return Poll!.Id;
}

export async function LoadPolls(Actor: Viewer, Ids: string[]): Promise<PollView[]> {
	if (Ids.length === 0) return [];
	const [Rows, Options, Own, Voters] = await Promise.all([
		Db.select().from(Polls).where(inArray(Polls.Id, Ids)),
		Db.select({ Id: PollOptions.Id, PollId: PollOptions.PollId, Label: PollOptions.Label, Votes: sql<number>`(select count(*)::int from poll_votes where option_id = ${PollOptions.Id})` }).from(PollOptions).where(inArray(PollOptions.PollId, Ids)).orderBy(asc(PollOptions.Position)),
		Db.select().from(PollVotes).where(and(inArray(PollVotes.PollId, Ids), eq(PollVotes.UserId, Actor.Id))),
		Db.select({ PollId: PollVotes.PollId, Total: sql<number>`count(distinct ${PollVotes.UserId})::int` }).from(PollVotes).where(inArray(PollVotes.PollId, Ids)).groupBy(PollVotes.PollId),
	]);
	return Rows.map((Row) => {
		const MyOptionIds = Own.filter((Vote) => Vote.PollId === Row.Id).map((Vote) => Vote.OptionId);
		const IsClosed = Row.ClosesAt <= new Date();
		return {
			Id: Row.Id,
			Question: Row.Question,
			IsMultiple: Row.Multiple,
			IsVerifiedOnly: Row.VerifiedOnly,
			ClosesAt: Row.ClosesAt,
			IsClosed,
			Voters: Voters.find((Item) => Item.PollId === Row.Id)?.Total ?? 0,
			MyOptionIds,
			Options: Options.filter((Option) => Option.PollId === Row.Id).map((Option) => ({ Id: Option.Id, Label: Option.Label, Votes: IsClosed || MyOptionIds.length > 0 ? Option.Votes : null })),
		};
	});
}

async function FindPoll(Actor: Viewer, PollId: string) {
	const [Post] = z.uuid().safeParse(PollId).success ? await Db.select({ Id: Tables.Posts.Id }).from(Tables.Posts).where(eq(Tables.Posts.PollId, PollId)) : [];
	if (!Post) throw new AppError("Not found.", "not_found");
	return FindPost(Actor, Post.Id);
}

export async function VoteInPoll(Actor: Viewer, PollId: string, Chosen: string[]) {
	const OptionIds = [...new Set(z.array(z.uuid()).max(10).parse(Chosen))];
	if (OptionIds.length === 0) throw new AppError("Choose an answer first.");
	const { Post } = await FindPoll(Actor, PollId);
	const { Membership } = await RequireWriter(Actor, Post.CommunityId);
	await RateLimit(`vote:${Actor.Id}`, 60, 3600);
	const IsFirst = await Db.transaction(async (Connection) => {
		await Connection.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${PollId}:${Actor.Id}`}, 0))`);
		const [Poll] = await Connection.select().from(Polls).where(eq(Polls.Id, PollId)).for("share");
		if (!Poll) throw new AppError("Not found.", "not_found");
		if (Poll.ClosesAt <= new Date()) throw new AppError("This poll is closed.", "conflict");
		if (Poll.VerifiedOnly && !Membership.VerifiedAt) throw new AppError("Only verified residents can vote in this poll.", "forbidden");
		if (!Poll.Multiple && OptionIds.length > 1) throw new AppError("Choose one answer.");
		const Valid = await Connection.select({ Id: PollOptions.Id }).from(PollOptions).where(and(eq(PollOptions.PollId, PollId), inArray(PollOptions.Id, OptionIds)));
		if (Valid.length !== OptionIds.length) throw new AppError("Choose an answer first.");
		const Previous = await Connection.delete(PollVotes).where(and(eq(PollVotes.PollId, PollId), eq(PollVotes.UserId, Actor.Id))).returning();
		await Connection.insert(PollVotes).values(OptionIds.map((OptionId) => ({ PollId, OptionId, UserId: Actor.Id })));
		return Previous.length === 0;
	});
	if (IsFirst) await Track("poll_voted", Actor, Post.CommunityId, true);
	return (await LoadPolls(Actor, [PollId]))[0]!;
}

export async function ClosePoll(Actor: Viewer, PollId: string) {
	const { Post, IsMine, IsStaff } = await FindPoll(Actor, PollId);
	if (!IsMine && !IsStaff) throw new AppError("You do not have permission to do that.", "forbidden");
	await RequireWriter(Actor, Post.CommunityId);
	await Db.update(Polls).set({ ClosesAt: new Date() }).where(and(eq(Polls.Id, PollId), sql`${Polls.ClosesAt} > now()`));
	await Audit(Actor.Id, "poll.closed", { CommunityId: Post.CommunityId, TargetType: "poll", TargetId: PollId });
	return (await LoadPolls(Actor, [PollId]))[0]!;
}
