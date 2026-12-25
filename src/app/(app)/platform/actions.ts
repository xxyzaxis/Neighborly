"use server";

import { revalidatePath } from "next/cache";

import { RunAction } from "@/server/action";
import { DecideApplication } from "@/server/services/ambassadors";
import type { BillingTarget } from "@/server/services/billing";
import { DecideChange, DecideClaim, PlaceBusiness, RemoveOwner } from "@/server/services/businesses";
import { DeleteFlag, SaveFlag } from "@/server/services/flags";
import { DecideEscalation } from "@/server/services/moderation";
import { DeclinePilot, GrantPilot, RevokePilot } from "@/server/services/pilots";
import { AnswerTicket, CloseCommunity, RestoreCommunity, SetPlatformRole, SetTicketStatus, SuspendUser, UnsuspendUser, VerifyCommunity, VerifyOrganization } from "@/server/services/platform";
import { DecideSponsorship, RecordSponsorshipPayment, StopSponsorship } from "@/server/services/sponsorships";
import { RequireViewer, type Viewer } from "@/server/session";

async function Change<Data>(Work: (Actor: Viewer) => Promise<Data>) {
	return RunAction(async () => {
		const Outcome = await Work(await RequireViewer());
		revalidatePath("/platform", "layout");
		return Outcome;
	});
}

export async function SuspendUserAction(UserId: string, Reason: string, Until: string) {
	return Change((Actor) => SuspendUser(Actor, UserId, { Reason, Until: new Date(`${Until}T21:59:00Z`) }));
}

export async function UnsuspendUserAction(UserId: string, Reason: string) {
	return Change((Actor) => UnsuspendUser(Actor, UserId, Reason));
}

export async function SetPlatformRoleAction(UserId: string, Role: "user" | "support" | "moderator" | "admin") {
	return Change((Actor) => SetPlatformRole(Actor, UserId, Role));
}

export async function VerifyCommunityAction(CommunityId: string, IsVerified: boolean) {
	return Change((Actor) => VerifyCommunity(Actor, CommunityId, IsVerified));
}

export async function CloseCommunityAction(CommunityId: string, Reason: string) {
	return Change((Actor) => CloseCommunity(Actor, CommunityId, Reason));
}

export async function RestoreCommunityAction(CommunityId: string) {
	return Change((Actor) => RestoreCommunity(Actor, CommunityId));
}

export async function VerifyOrganizationAction(OrganizationId: string, IsVerified: boolean) {
	return Change((Actor) => VerifyOrganization(Actor, OrganizationId, IsVerified));
}

export async function DecideClaimAction(ClaimId: string, IsApproved: boolean, Note = "") {
	return Change((Actor) => DecideClaim(Actor, ClaimId, { IsApproved, Note }));
}

export async function PlaceBusinessAction(BusinessId: string, PlaceId: string) {
	return Change((Actor) => PlaceBusiness(Actor, BusinessId, PlaceId));
}

export async function DecideChangeAction(ChangeId: string, IsApproved: boolean, Note = "") {
	return Change((Actor) => DecideChange(Actor, ChangeId, { IsApproved, Note }));
}

export async function StopSponsorshipAction(SponsorshipId: string, Reason: string) {
	return Change((Actor) => StopSponsorship(Actor, SponsorshipId, Reason));
}

export async function DecideSponsorshipAction(SponsorshipId: string, IsApproved: boolean, Note = "", PriceCents: number | null = null) {
	return Change((Actor) => DecideSponsorship(Actor, SponsorshipId, { IsApproved, Note, PriceCents }));
}

export async function RecordSponsorshipPaymentAction(SponsorshipId: string, PaidCents: number | null) {
	return Change((Actor) => RecordSponsorshipPayment(Actor, SponsorshipId, PaidCents));
}

export async function DecideEscalationAction(ReportId: string, Input: Parameters<typeof DecideEscalation>[2]) {
	return Change((Actor) => DecideEscalation(Actor, ReportId, Input));
}

export async function DecideApplicationAction(UserId: string, IsApproved: boolean) {
	return Change((Actor) => DecideApplication(Actor, UserId, IsApproved));
}

export async function AnswerTicketAction(TicketId: string, Reply: string) {
	return Change((Actor) => AnswerTicket(Actor, TicketId, Reply));
}

export async function SetTicketStatusAction(TicketId: string, Status: "open" | "closed") {
	return Change((Actor) => SetTicketStatus(Actor, TicketId, Status));
}

export async function SaveFlagAction(Input: { Key: string; Description: string; Enabled: boolean; Slugs: string[] }, Before?: Record<string, unknown>) {
	return Change((Actor) => SaveFlag(Actor, Input, Before));
}

export async function DeleteFlagAction(Key: string) {
	return Change((Actor) => DeleteFlag(Actor, Key));
}

export async function RemoveOwnerAction(BusinessId: string, Reason: string) {
	return Change((Actor) => RemoveOwner(Actor, BusinessId, Reason));
}

export async function GrantPilotAction(Target: BillingTarget, Input: Parameters<typeof GrantPilot>[2]) {
	return Change((Actor) => GrantPilot(Actor, Target, Input));
}

export async function RevokePilotAction(GrantId: string, Reason: string) {
	return Change((Actor) => RevokePilot(Actor, GrantId, Reason));
}

export async function DeclinePilotAction(RequestId: string, Reason: string) {
	return Change((Actor) => DeclinePilot(Actor, RequestId, Reason));
}
