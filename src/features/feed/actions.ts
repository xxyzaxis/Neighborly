"use server";

import { RunAction } from "@/server/action";
import { DraftAnnouncement, SummarizeDiscussion, TranslateContent } from "@/server/services/assist";
import { AddComment, DeleteComment, EditComment, LoadDiscussion, MarkHelpful, SuggestMembers } from "@/server/services/comments";
import { DismissNotice, ListFeed, type FeedInput } from "@/server/services/feed";
import { ModerateContent } from "@/server/services/moderation";
import { ClosePoll, VoteInPoll } from "@/server/services/polls";
import { CountCopies, CountRecipients, CreatePost, DeletePost, EditPost, FollowPost, GetPost, HidePost, LockPost, MarkAnnouncement, PinPost, ReactToPost, RestorePost, SharePost, type PostInput } from "@/server/services/posts";
import { SetBlock, SetFollow, SetMute } from "@/server/services/profiles";
import { SetSaved } from "@/server/services/saved";
import { FindSimilar } from "@/server/services/search";
import { RequireViewer } from "@/server/session";

import type { ReactionKind } from "./text";
import type { SaveTarget } from "./types";

export async function LoadFeed(Input: FeedInput, SkipIds: string[]) {
	return RunAction(async () => ListFeed(await RequireViewer(), Input, SkipIds));
}

export async function ReadPost(PostId: string) {
	return RunAction(async () => (await GetPost(await RequireViewer(), PostId)).View);
}

export async function PublishPost(Input: PostInput) {
	return RunAction(async () => CreatePost(await RequireViewer(), Input));
}

export async function CountPeople(CommunityId: string, Entrance: string) {
	return RunAction(async () => CountRecipients(await RequireViewer(), CommunityId, Entrance));
}

export async function SavePostEdit(PostId: string, Input: Parameters<typeof EditPost>[2]) {
	return RunAction(async () => EditPost(await RequireViewer(), PostId, Input));
}

export async function RemovePost(PostId: string, IsEverywhere = false) {
	return RunAction(async () => DeletePost(await RequireViewer(), PostId, IsEverywhere));
}

export async function CountPostCopies(PostId: string) {
	return RunAction(async () => CountCopies(await RequireViewer(), PostId));
}

export async function BringBackPost(PostId: string) {
	return RunAction(async () => RestorePost(await RequireViewer(), PostId));
}

export async function React(PostId: string, Kind: ReactionKind | null) {
	return RunAction(async () => ReactToPost(await RequireViewer(), PostId, Kind));
}

export async function ToggleSave(Target: SaveTarget, IsOn: boolean) {
	return RunAction(async () => SetSaved(await RequireViewer(), Target, IsOn));
}

export async function ToggleFollow(PostId: string, IsOn: boolean) {
	return RunAction(async () => FollowPost(await RequireViewer(), PostId, IsOn));
}

export async function ToggleHidden(PostId: string, IsOn: boolean) {
	return RunAction(async () => HidePost(await RequireViewer(), PostId, IsOn));
}

export async function TogglePin(PostId: string, IsOn: boolean) {
	return RunAction(async () => PinPost(await RequireViewer(), PostId, IsOn));
}

export async function ToggleLock(PostId: string, IsOn: boolean) {
	return RunAction(async () => LockPost(await RequireViewer(), PostId, IsOn));
}

export async function ToggleMute(PersonId: string, IsOn: boolean) {
	return RunAction(async () => SetMute(await RequireViewer(), PersonId, IsOn));
}

export async function ToggleBlock(PersonId: string, IsOn: boolean) {
	return RunAction(async () => SetBlock(await RequireViewer(), PersonId, IsOn));
}

export async function TogglePersonFollow(PersonId: string, IsOn: boolean) {
	return RunAction(async () => SetFollow(await RequireViewer(), PersonId, IsOn));
}

export async function ShareToCommunity(PostId: string, Input: { CommunityId: string; Note: string }) {
	return RunAction(async () => SharePost(await RequireViewer(), PostId, Input));
}

export async function MarkRead(PostId: string, IsAcknowledged: boolean, Seen?: string) {
	return RunAction(async () => MarkAnnouncement(await RequireViewer(), PostId, IsAcknowledged, Seen));
}

export async function ToggleDismissed(PostId: string, IsOn: boolean) {
	return RunAction(async () => DismissNotice(await RequireViewer(), PostId, IsOn));
}

export async function Vote(PollId: string, OptionIds: string[]) {
	return RunAction(async () => VoteInPoll(await RequireViewer(), PollId, OptionIds));
}

export async function EndPoll(PollId: string) {
	return RunAction(async () => ClosePoll(await RequireViewer(), PollId));
}

export async function LoadComments(PostId: string, Options: { After?: string | null; RootId?: string | null }) {
	return RunAction(async () => LoadDiscussion(await RequireViewer(), PostId, Options));
}

export async function Comment(PostId: string, Input: { Body: string; ParentId?: string | null }) {
	return RunAction(async () => AddComment(await RequireViewer(), PostId, Input));
}

export async function SaveCommentEdit(CommentId: string, Body: string) {
	return RunAction(async () => EditComment(await RequireViewer(), CommentId, Body));
}

export async function RemoveComment(CommentId: string, IsOn: boolean) {
	return RunAction(async () => DeleteComment(await RequireViewer(), CommentId, IsOn));
}

export async function ToggleHelpful(CommentId: string, IsOn: boolean) {
	return RunAction(async () => MarkHelpful(await RequireViewer(), CommentId, IsOn));
}

export async function FindMembers(CommunityId: string, Prefix: string) {
	return RunAction(async () => SuggestMembers(await RequireViewer(), CommunityId, Prefix));
}

export async function FindSimilarContent(Input: { CommunityId: string; Kind: "question" | "issue"; Text: string }) {
	return RunAction(async () => FindSimilar(await RequireViewer(), Input));
}

export async function Translate(Target: { PostId: string } | { CommentId: string }) {
	return RunAction(async () => TranslateContent(await RequireViewer(), Target));
}

export async function Summarize(PostId: string) {
	return RunAction(async () => SummarizeDiscussion(await RequireViewer(), PostId));
}

export async function Draft(Input: { CommunityId: string; Notes: string }) {
	return RunAction(async () => DraftAnnouncement(await RequireViewer(), Input));
}

export async function RemoveAsStaff(Target: { PostId: string } | { CommentId: string }, Reason: string) {
	return RunAction(async () => ModerateContent(await RequireViewer(), Target, { Action: "remove", Reason }));
}
