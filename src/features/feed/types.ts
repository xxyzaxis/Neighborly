import type { HelpCategories, HelpStatuses, IssueStatuses, ListingStatuses, ListingTypes, PostCategory } from "@/lib/catalog";

import type { Reason } from "./ranking";
import type { ReactionKind } from "./text";

export type Person = { Id: string; Name: string; Image: string | null };
export type Mention = { Id: string; Name: string };
export type FeedMode = "for_you" | "latest" | "announcements" | "following";
export type SaveTarget = { PostId: string } | { EventId: string } | { ListingId: string } | { BusinessId: string };

export type PollView = {
	Id: string;
	Question: string;
	IsMultiple: boolean;
	IsVerifiedOnly: boolean;
	ClosesAt: Date;
	IsClosed: boolean;
	Voters: number;
	MyOptionIds: string[];
	Options: { Id: string; Label: string; Votes: number | null }[];
};

export type Attachment =
	| { Kind: "event"; Id: string; Title: string; StartsAt: Date; EndsAt: Date; Venue: string; IsCancelled: boolean; Going: number; MediaId: string | null }
	| { Kind: "listing"; Id: string; Title: string; Type: keyof typeof ListingTypes; PriceCents: number | null; Currency: string; Status: keyof typeof ListingStatuses; Category: string; Area: string; MediaId: string | null }
	| { Kind: "help"; Id: string; Title: string; Direction: "request" | "offer"; Status: keyof typeof HelpStatuses; Timing: string; Category: keyof typeof HelpCategories }
	| { Kind: "issue"; Id: string; Title: string; Status: keyof typeof IssueStatuses; Location: string }
	| { Kind: "lost"; Id: string; Title: string; IsLost: boolean; Area: string; IsResolved: boolean }
	| { Kind: "poll"; Id: string; Poll: PollView };

export type SharedPost = { Id: string; Title: string; Excerpt: string; IsClaimingOfficial: boolean; AuthorName: string; CommunityName: string; CommunitySlug: string; Href: string | null; MediaId: string | null } | "gone";

export type PostView = {
	Id: string;
	Version?: string;
	EditVersion?: string;
	Community: { Id: string; Name: string; Slug: string; Kind: string; IsPublic: boolean };
	Author: Person | null;
	Category: PostCategory;
	Title: string;
	Body: string;
	Language: "en" | "sk";
	Area: string;
	CommentsEnabled: boolean;
	IsOfficial: boolean;
	IsClaimingOfficial: boolean;
	Priority: "normal" | "important" | "urgent";
	PublishAt: Date;
	IsScheduled: boolean;
	ExpiresAt: Date | null;
	AboutOn: string | null;
	Entrance: string;
	IsExpired: boolean;
	EditedAt: Date | null;
	IsPinned: boolean;
	IsLocked: boolean;
	CommentCount: number;
	Reactions: { Kind: ReactionKind; Count: number }[];
	MyReaction: ReactionKind | null;
	IsSaved: boolean;
	IsFollowing: boolean;
	FollowsAuthor: boolean;
	IsAcknowledged: boolean;
	Media: { Id: string; Alt: string; Width: number; Height: number }[];
	Documents: { Id: string; Name: string; Bytes: number }[];
	Mentions: Mention[];
	Attachment: Attachment | null;
	Shared: SharedPost | null;
	IsMine: boolean;
	HasLeft?: boolean;
	CanEdit: boolean;
	CanModerate: boolean;
	CanShare: boolean;
	CanTranslate: boolean;
	Reasons: Reason[];
};

export type CommentView = {
	Id: string;
	ParentId: string | null;
	Depth: number;
	State: "visible" | "deleted" | "removed" | "hidden";
	Author: Person | null;
	Role: "member" | "moderator" | "admin" | "owner" | null;
	Body: string;
	CanTranslate: boolean;
	Mentions: Mention[];
	HelpfulCount: number;
	IsHelpful: boolean;
	IsMine: boolean;
	CreatedAt: Date;
	EditedAt: Date | null;
	Replies: CommentView[];
	HiddenReplies: number;
};

export type SearchType = "posts" | "events" | "listings" | "help" | "businesses" | "communities" | "people" | "pages";
export type SearchHit = { Type: SearchType; Id: string; Title: string; Text: string; Meta: string; Href: string; At: Date | null; EndsAt: Date | null; MediaId: string | null; Image: string | null; Category: string; Topic: string; PriceCents: number | null; MatchedIn: "title" | "text" | "topic" | "date" | "kind"; Matched: string[]; IsNear: boolean; Score: number; MoreDates?: number };

export function PostHref(Post: { Id: string; Attachment?: Attachment | null; EventId?: string | null; ListingId?: string | null; HelpRequestId?: string | null; IssueId?: string | null; LostItemId?: string | null }) {
	const Linked = Post.Attachment;
	if (Post.EventId || Linked?.Kind === "event") return `/events/${Post.EventId ?? Linked!.Id}`;
	if (Post.ListingId || Linked?.Kind === "listing") return `/market/${Post.ListingId ?? Linked!.Id}`;
	if (Post.HelpRequestId || Linked?.Kind === "help") return `/help/${Post.HelpRequestId ?? Linked!.Id}`;
	if (Post.IssueId || Linked?.Kind === "issue") return `/issues/${Post.IssueId ?? Linked!.Id}`;
	if (Post.LostItemId || Linked?.Kind === "lost") return `/lost/${Post.LostItemId ?? Linked!.Id}`;
	return `/p/${Post.Id}`;
}

export function TargetOf(Post: PostView): SaveTarget {
	if (Post.Attachment?.Kind === "event") return { EventId: Post.Attachment.Id };
	if (Post.Attachment?.Kind === "listing") return { ListingId: Post.Attachment.Id };
	return { PostId: Post.Id };
}

export function LangFor(Post: Pick<PostView, "Language">, Language: "en" | "sk") {
	return Post.Language === Language ? undefined : Post.Language;
}
