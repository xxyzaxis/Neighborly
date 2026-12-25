"use server";

import { refresh } from "next/cache";

import { RunAction } from "@/server/action";
import { ChangeAnnouncement, CloseCommunity, CreateCommunity, FindSimilarCommunities, JoinCommunity, LeaveCommunity, LeaveOrganization, PublishToMany, SetMuted, UpdateCommunity, UpdateRequest, VerifyByEmail } from "@/server/services/communities";
import { EraseContributions, ListOwnEvents } from "@/server/services/departure";
import { AcceptInvitation, CreateInvitation, GetPersonalInvitation, ImportMembers, InviteByEmail, PreviewImport, RevokeInvitation, SetInvitationAccess } from "@/server/services/invitations";
import { DecideRequests, EndMembership, FindMembers, GetMemberHistory, HandOver, SetHome, SetRole, SetVerified } from "@/server/services/members";
import { PinPost, RemindReaders, RestorePost } from "@/server/services/posts";
import { RequireViewer } from "@/server/session";

function Change<Data>(Work: () => Promise<Data>) {
	return RunAction(async () => {
		const Outcome = await Work();
		refresh();
		return Outcome;
	});
}

export type Home = { Flat: string; Entrance: string };

export async function Join(CommunityId: string, Note?: string, Home?: Home) {
	return Change(async () => JoinCommunity(await RequireViewer(), CommunityId, Note, Home));
}

export async function ChangeRequest(CommunityId: string, Note: string, Home?: Home) {
	return Change(async () => UpdateRequest(await RequireViewer(), CommunityId, Note, Home));
}

export async function Leave(CommunityId: string, DeletePosts: boolean) {
	return RunAction(async () => LeaveCommunity(await RequireViewer(), CommunityId, { DeletePosts }));
}

export async function FindOwnEvents(CommunityId: string) {
	return RunAction(async () => ListOwnEvents(await RequireViewer(), CommunityId));
}

export async function EraseMine(CommunityId: string) {
	return Change(async () => EraseContributions(await RequireViewer(), CommunityId));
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

export async function SaveSettings(CommunityId: string, Input: Parameters<typeof UpdateCommunity>[2], Before?: Record<string, unknown>) {
	return Change(async () => UpdateCommunity(await RequireViewer(), CommunityId, Input, Before));
}

export async function Close(CommunityId: string, Name: string) {
	return RunAction(async () => CloseCommunity(await RequireViewer(), CommunityId, Name));
}

export async function EndOrganizationLink(CommunityId: string) {
	return Change(async () => LeaveOrganization(await RequireViewer(), CommunityId));
}

export async function AcceptCode(Code: string, Note?: string, Home?: Home) {
	return RunAction(async () => AcceptInvitation(await RequireViewer(), Code, Note, Home));
}

export async function MyInvitation(CommunityId: string) {
	return RunAction(async () => GetPersonalInvitation(await RequireViewer(), CommunityId));
}

export async function AddInvitation(CommunityId: string, Input: Parameters<typeof CreateInvitation>[2]) {
	return Change(async () => CreateInvitation(await RequireViewer(), CommunityId, Input));
}

export async function SetCodeAccess(InvitationId: string, SkipsApproval: boolean) {
	return RunAction(async () => SetInvitationAccess(await RequireViewer(), InvitationId, SkipsApproval));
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

export async function CheckImport(CommunityId: string, Csv: string) {
	return RunAction(async () => PreviewImport(await RequireViewer(), CommunityId, Csv));
}

export async function AnswerRequests(CommunityId: string, UserIds: string[], IsApproved: boolean, IsVerified?: boolean, Reason?: string) {
	return Change(async () => DecideRequests(await RequireViewer(), CommunityId, UserIds, IsApproved, IsVerified, Reason));
}

export async function SaveHome(CommunityId: string, UserId: string, Home: Home, Before?: Record<string, unknown>) {
	return Change(async () => SetHome(await RequireViewer(), CommunityId, UserId, Home, Before));
}

export async function MovedOut(CommunityId: string, UserId: string) {
	return Change(async () => EndMembership(await RequireViewer(), CommunityId, UserId));
}

export async function Remind(PostId: string) {
	return Change(async () => RemindReaders(await RequireViewer(), PostId));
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

export async function EditAnnouncement(PostId: string, Kind: "pin" | "unpin" | "end" | "delete" | "publish" | "restore") {
	return Change(async () => {
		const Actor = await RequireViewer();
		if (Kind === "pin" || Kind === "unpin") await PinPost(Actor, PostId, Kind === "pin");
		else if (Kind === "restore") await RestorePost(Actor, PostId);
		else await ChangeAnnouncement(Actor, PostId, Kind);
	});
}

export async function AnnounceToMany(Input: Parameters<typeof PublishToMany>[1]) {
	return Change(async () => PublishToMany(await RequireViewer(), Input));
}
