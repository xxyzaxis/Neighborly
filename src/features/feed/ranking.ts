import type { PostCategory } from "@/lib/catalog";

import type { FeedMode } from "./types";

export type ReasonKey = "pinned" | "official" | "urgent" | "newest" | "fresh" | "author" | "discussion" | "active" | "unanswered" | "soon" | "help" | "safety" | "interest" | "building" | "settled" | "repeated";
export type Reason = { Key: ReasonKey; Points: number; Detail?: string };

export type Candidate = {
	Id: string;
	PublishAt: Date;
	LastActivityAt: Date;
	AuthorId: string | null;
	Category: PostCategory;
	CommunityKind: string;
	CommunityTopic: string;
	CommentCount: number;
	ReactionCount: number;
	EventStartsAt: Date | null;
	IsOpenHelp: boolean;
	IsSettled: boolean;
	IsOfficial: boolean;
	FollowsAuthor: boolean;
	FollowsPost: boolean;
};

const InterestByCategory: Partial<Record<PostCategory, string>> = { event: "events", marketplace: "second_hand", help: "helping", recommendation: "businesses" };

export function ScorePost(Post: Candidate, Viewer: { Id: string; Interests: string[] }, Now: Date) {
	const Hours = Math.max(0, (Now.getTime() - Post.PublishAt.getTime()) / 3_600_000);
	const Reasons: Reason[] = [{ Key: "fresh", Points: 100 * 0.5 ** (Hours / 36) }];
	const Add = (Key: ReasonKey, Points: number, Detail?: string) => Reasons.push({ Key, Points, Detail });
	const IsMine = Post.AuthorId === Viewer.Id;
	const HoursToEvent = Post.EventStartsAt ? (Post.EventStartsAt.getTime() - Now.getTime()) / 3_600_000 : null;
	if (Post.IsOfficial && Hours < 72) Add("official", 40);
	if (Post.Category === "safety") Add("safety", 35);
	if (HoursToEvent !== null && HoursToEvent > 0 && HoursToEvent <= 72) Add("soon", 40);
	if (Post.FollowsAuthor) Add("author", 25);
	if (Post.FollowsPost && !IsMine && Now.getTime() - Post.LastActivityAt.getTime() < 172_800_000 && Post.CommentCount > 0) Add("discussion", 20);
	if (Post.Category === "question" && Post.CommentCount === 0 && Hours < 168 && !IsMine) Add("unanswered", 22);
	if (Post.IsOpenHelp && !IsMine) Add("help", 20);
	const Interest = [InterestByCategory[Post.Category], Post.CommunityTopic].find((Name) => Name && Viewer.Interests.includes(Name));
	if (Interest) Add("interest", 15, Interest);
	const Activity = Math.min(18, 6 * Math.log1p(Post.CommentCount + Post.ReactionCount / 2));
	if (Activity >= 6) Add("active", Activity);
	if (Post.CommunityKind === "building") Add("building", 8);
	if (Post.IsSettled || (HoursToEvent !== null && HoursToEvent <= 0)) Add("settled", -45);
	return Reasons;
}

export function RankPosts(Posts: Candidate[], Viewer: { Id: string; Interests: string[] }, Now: Date) {
	const Scored = Posts.map((Post) => {
		const Reasons = ScorePost(Post, Viewer, Now);
		return { Id: Post.Id, AuthorId: Post.IsOfficial ? null : Post.AuthorId, Reasons, Score: Reasons.reduce((Sum, Reason) => Sum + Reason.Points, 0) };
	}).sort(InOrder);
	const Seen = new Map<string, number>();
	for (const Item of Scored) {
		if (!Item.AuthorId) continue;
		const Earlier = Seen.get(Item.AuthorId) ?? 0;
		Seen.set(Item.AuthorId, Earlier + 1);
		if (Earlier === 0) continue;
		const Points = -Math.min(30, Earlier * 10);
		Item.Reasons.push({ Key: "repeated", Points });
		Item.Score += Points;
	}
	return SpaceAuthors(Scored.sort(InOrder)).map((Item) => ({ Id: Item.Id, Score: Math.round(Item.Score * 1000) / 1000, Reasons: Item.Reasons.filter((Reason) => Math.abs(Reason.Points) >= 4).sort((First, Second) => Second.Points - First.Points) }));
}

export function SpaceAuthors<Item extends { AuthorId: string | null }>(Items: Item[], Span = 8, Most = 2) {
	const Waiting = [...Items];
	const Placed: Item[] = [];
	const Fits = (Item: Item) => {
		if (!Item.AuthorId) return true;
		const Recent = Placed.slice(-(Span - 1));
		return Recent.at(-1)?.AuthorId !== Item.AuthorId && Recent.filter((Other) => Other.AuthorId === Item.AuthorId).length < Most;
	};
	while (Waiting.length > 0) {
		const Position = Waiting.findIndex(Fits);
		const Apart = Position >= 0 ? Position : Waiting.findIndex((Item) => Item.AuthorId !== Placed.at(-1)!.AuthorId);
		Placed.push(...Waiting.splice(Math.max(0, Apart), 1));
	}
	return Placed;
}

function InOrder(First: { Id: string; Score: number }, Second: { Id: string; Score: number }) {
	return Second.Score - First.Score || (First.Id < Second.Id ? 1 : -1);
}

export function CanAdvertise(Mode: FeedMode, Category: PostCategory | null) {
	return Mode === "for_you" && Category === null;
}
