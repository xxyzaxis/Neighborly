"use client";

import { useState } from "react";

import { useT } from "@/i18n/client";
import { Interests } from "@/lib/catalog";
import { Button, LinkButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Field, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { RemoveAsStaff, ShareToCommunity } from "./actions";
import type { Reason } from "./ranking";
import type { PostView } from "./types";

export type CommunityOption = { Id: string; Name: string };

export function RemoveDialog(Props: { Target: { PostId: string } | { CommentId: string }; IsOpen: boolean; OnClose: () => void; OnDone: () => void }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [Reason, SetReason] = useState("");
	return (
		<Dialog IsOpen={Props.IsOpen} OnClose={Props.OnClose} Title={T("Remove as a moderator")} Description={T("The author is told the reason and can appeal. The removal is logged.")} Footer={
			<>
				<Button onClick={Props.OnClose}>{T("Cancel")}</Button>
				<Button Kind="danger" IsLoading={IsWorking} disabled={Reason.trim().length < 10} onClick={async () => {
					const Outcome = await Run(() => RemoveAsStaff(Props.Target, Reason), { Success: T("Removed. The author was told why."), IsInline: true });
					if (!Outcome.Ok) return;
					Props.OnClose();
					Props.OnDone();
				}}>{T("Remove")}</Button>
			</>
		}>
			<Field Label={T("Reason")} Hint={T("At least 10 characters. Name the rule it breaks.")} Error={Failure?.Error}>
				<Textarea value={Reason} maxLength={1000} onChange={(Event) => SetReason(Event.target.value)} />
			</Field>
		</Dialog>
	);
}

export function ShareDialog(Props: { Post: PostView; Communities: CommunityOption[]; IsOpen: boolean; OnClose: () => void }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Others = Props.Communities.filter((Item) => Item.Id !== Props.Post.Community.Id);
	const [CommunityId, SetCommunityId] = useState("");
	const [Note, SetNote] = useState("");
	const Target = CommunityId || Others[0]?.Id || "";
	return (
		<Dialog IsOpen={Props.IsOpen} OnClose={Props.OnClose} Title={T("Share with another community")} Description={Others.length > 0 ? T("Members there see the text, the author's name, and where it comes from. Photos and comments stay here.") : undefined} Footer={Others.length > 0 ? (
			<>
				<Button onClick={Props.OnClose}>{T("Cancel")}</Button>
				<Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
					const Outcome = await Run(() => ShareToCommunity(Props.Post.Id, { CommunityId: Target, Note }), { Success: T("Shared"), IsInline: true });
					if (Outcome.Ok) {
						SetNote("");
						Props.OnClose();
					}
				}}>{T("Share")}</Button>
			</>
		) : undefined}>
			{Others.length === 0 ? (
				<div className="space-y-4">
					<p className="text-muted">{T("You are only in this community. Join another one to share posts between them.")}</p>
					<LinkButton href="/communities">{T("Find or start a community")}</LinkButton>
				</div>
			) : (
				<div className="space-y-4">
					<Field Label={T("Community")} Error={ErrorFor("CommunityId")}>
						<Select value={Target} onChange={(Event) => SetCommunityId(Event.target.value)}>{Others.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Name}</option>)}</Select>
					</Field>
					<Field Label={T("Add a note")} IsOptional={T("optional")} Error={Failure && Failure.Field !== "CommunityId" ? Failure.Error : null}>
						<Textarea value={Note} maxLength={1000} placeholder={T("Why it matters to people there")} onChange={(Event) => SetNote(Event.target.value)} />
					</Field>
				</div>
			)}
		</Dialog>
	);
}

export function WhyDialog(Props: { Post: PostView; IsOpen: boolean; OnClose: () => void }) {
	const T = useT();
	const { Post } = Props;
	const Explain = (Reason: Reason) => {
		const Name = Post.Author?.Name ?? "";
		const Texts = {
			urgent: T("It is marked urgent by the people who run {community}.", { community: Post.Community.Name }),
			pinned: T("A moderator of {community} pinned it.", { community: Post.Community.Name }),
			official: T("It is an official announcement from {community}.", { community: Post.Community.Name }),
			newest: T("You are looking at the latest posts, newest first. Nothing else changes the order."),
			fresh: Reason.Points >= 40 ? T("It is new in {community}.", { community: Post.Community.Name }) : T("It was posted recently in {community}.", { community: Post.Community.Name }),
			author: T("You follow {name}.", { name: Name }),
			discussion: T("You follow this discussion."),
			active: T("Neighbors are commenting and reacting."),
			unanswered: T("Nobody has answered this question yet."),
			soon: T("It starts in the next three days."),
			help: T("A neighbor is still looking for help."),
			safety: T("It is about safety."),
			interest: T("It matches an interest in your profile: {interest}.", { interest: T(Interests[(Reason.Detail ?? "events") as keyof typeof Interests] ?? Interests.events) }),
			building: T("It is from your building."),
			settled: T("It is moved down because it is already over or taken."),
			repeated: T("It is moved down because the same person has other recent posts."),
		};
		return Texts[Reason.Key];
	};
	const Raised = Post.Reasons.filter((Reason) => Reason.Points > 0);
	const Lowered = Post.Reasons.filter((Reason) => Reason.Points < 0);
	const IsRanked = Post.Reasons.some((Reason) => Reason.Key === "fresh");
	return (
		<Dialog IsOpen={Props.IsOpen} OnClose={Props.OnClose} Title={T("Why am I seeing this?")}>
			<ol className="space-y-2.5">
				{[...Raised, ...Lowered].map((Reason, Position) => (
					<li key={Reason.Key} className="flex gap-3"><span className="w-4 shrink-0 text-right text-muted tabular-nums">{Position + 1}</span><span>{Explain(Reason)}</span></li>
				))}
			</ol>
			{IsRanked && (
				<div className="mt-5 space-y-2 border-t border-line pt-4 text-sm text-muted">
					<p>{T("The reasons are listed by how much they count. For You adds up points for new posts, official announcements, safety, events that start soon, open requests, unanswered questions, active discussions, people and discussions you follow, and your interests.")}</p>
					<p>{T("It never uses how long you look at a post, your messages, or advertising. Prefer plain time order? Switch to Latest.")}</p>
				</div>
			)}
		</Dialog>
	);
}
