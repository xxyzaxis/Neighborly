"use server";

import { refresh } from "next/cache";

import { RunAction } from "@/server/action";
import { ChangeAnnouncement, CloseCommunity, CreateCommunity, FindSimilarCommunities, JoinCommunity, LeaveCommunity, PublishToMany, SetMuted, UpdateCommunity, VerifyByEmail } from "@/server/services/communities";
import { AcceptInvitation, CreateInvitation, GetPersonalInvitation, ImportMembers, InviteByEmail, RevokeInvitation } from "@/server/services/invitations";
import { DecideRequests, FindMembers, GetMemberHistory, HandOver, SetRole, SetVerified } from "@/server/services/members";
import { PinPost } from "@/server/services/posts";
import { RequireViewer } from "@/server/session";

function Change<Data>(Work: () => Promise<Data>) {
	return RunAction(async () => {
		const Outcome = await Work();
		refresh();
		return Outcome;
	});
}

export async function Join(CommunityId: string, Note?: string) {
	return Change(async () => JoinCommunity(await RequireViewer(), CommunityId, Note));
}

export async function Leave(CommunityId: string) {
	return RunAction(async () => LeaveCommunity(await RequireViewer(), CommunityId));
}

export async function CancelRequest(CommunityId: string) {
	return Change(async () => LeaveCommunity(await RequireViewer(), CommunityId));
}

export async function Mute(CommunityId: string, IsMuted: boolean) {
	return Change(async () => SetMuted(await RequireViewer(), CommunityId, IsMuted));
}

export async function VerifyEmailDomain(CommunityId: string) {
	return Change(async () => VerifyByEmail(await RequireViewer(), CommunityId));
}

export async function Create(Input: Parameters<typeof CreateCommunity>[1]) {
	return RunAction(async () => CreateCommunity(await RequireViewer(), Input));
}

export async function FindSimilar(Input: { Name: string; PlaceId: string | null }) {
	return RunAction(async () => FindSimilarCommunities(await RequireViewer(), Input));
}

export async function SaveSettings(CommunityId: string, Input: Parameters<typeof UpdateCommunity>[2]) {
	return Change(async () => UpdateCommunity(await RequireViewer(), CommunityId, Input));
}

export async function Close(CommunityId: string, Name: string) {
	return RunAction(async () => CloseCommunity(await RequireViewer(), CommunityId, Name));
}

export async function AcceptCode(Code: string, Note?: string) {
	return RunAction(async () => AcceptInvitation(await RequireViewer(), Code, Note));
}

export async function MyInvitation(CommunityId: string) {
	return RunAction(async () => GetPersonalInvitation(await RequireViewer(), CommunityId));
}

export async function AddInvitation(CommunityId: string, Input: Parameters<typeof CreateInvitation>[2]) {
	return Change(async () => CreateInvitation(await RequireViewer(), CommunityId, Input));
}

export async function Revoke(InvitationId: string) {
	return Change(async () => RevokeInvitation(await RequireViewer(), InvitationId));
}

export async function SendEmails(CommunityId: string, Input: Parameters<typeof InviteByEmail>[2]) {
	return Change(async () => InviteByEmail(await RequireViewer(), CommunityId, Input));
}

export async function Import(CommunityId: string, Input: Parameters<typeof ImportMembers>[2]) {
	return Change(async () => ImportMembers(await RequireViewer(), CommunityId, Input));
}

export async function AnswerRequests(CommunityId: string, UserIds: string[], IsApproved: boolean, IsVerified?: boolean) {
	return Change(async () => DecideRequests(await RequireViewer(), CommunityId, UserIds, IsApproved, IsVerified));
}

export async function Verify(CommunityId: string, UserId: string, IsVerified: boolean) {
	return Change(async () => SetVerified(await RequireViewer(), CommunityId, UserId, IsVerified));
}

export async function ChangeRole(CommunityId: string, UserId: string, Role: Parameters<typeof SetRole>[3]) {
	return Change(async () => SetRole(await RequireViewer(), CommunityId, UserId, Role));
}

export async function HandOverTo(CommunityId: string, UserId: string) {
	return Change(async () => HandOver(await RequireViewer(), CommunityId, UserId));
}

export async function SearchMembers(CommunityId: string, Query: string) {
	return RunAction(async () => FindMembers(await RequireViewer(), CommunityId, Query));
}

export async function ReadHistory(CommunityId: string, UserId: string) {
	return RunAction(async () => GetMemberHistory(await RequireViewer(), CommunityId, UserId));
}

export async function EditAnnouncement(PostId: string, Kind: "pin" | "unpin" | "end" | "delete" | "publish") {
	return Change(async () => {
		const Actor = await RequireViewer();
		if (Kind === "pin" || Kind === "unpin") await PinPost(Actor, PostId, Kind === "pin");
		else await ChangeAnnouncement(Actor, PostId, Kind);
	});
}

export async function AnnounceToMany(Input: Parameters<typeof PublishToMany>[1]) {
	return Change(async () => PublishToMany(await RequireViewer(), Input));
}
