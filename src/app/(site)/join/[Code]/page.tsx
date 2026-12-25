import { Check, Hourglass, LinkIcon, MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ClientAddress } from "@/features/account/address";
import { ResendConfirm } from "@/features/account/confirm-email";
import { AcceptButton, CodeForm } from "@/features/community/join-card";
import { KindIcon } from "@/features/community/labels";
import { CleanCode } from "@/features/community/code";
import { CommunityKinds } from "@/lib/catalog";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { PreviewInvitation } from "@/server/services/invitations";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Notice, VerifiedMark } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("You are invited"), robots: { index: false } };
}

export default async function InvitationPage(Props: { params: Promise<{ Code: string }> }) {
	const [{ Code }, Viewer, T, Address] = await Promise.all([Props.params, GetViewer(), GetT(), ClientAddress()]);
	const Found = await PreviewInvitation(Viewer, decodeURIComponent(Code), Address).catch((Caught) => {
		if (Caught instanceof AppError && Caught.Code === "rate_limited") return "busy" as const;
		throw Caught;
	});
	if (Found === "busy" || !Found || (Found.State !== "active" && Found.Status !== "active" && Found.Status !== "pending")) {
		return (
			<div className="mx-auto w-full max-w-[420px] px-5 py-14 sm:py-20">
				<h1 className="text-3xl">{Found === "busy" ? T("Too many tries") : Found ? T("This invitation no longer works") : T("We do not know this code")}</h1>
				<p className="mt-2 mb-7 text-muted">{Found === "busy" ? T("Wait ten minutes and open the link again.") : Found ? T("It expired, was used up, or was withdrawn. Ask the person who gave it to you for a new one.") : T("Compare it with your invitation, letter by letter. You can correct it below.")}</p>
				{Found !== "busy" && <CodeForm Initial={CleanCode(decodeURIComponent(Code))} />}
			</div>
		);
	}
	const Community = Found.Community!;
	const Next = `?next=${encodeURIComponent(`/join/${Found.Code}`)}`;
	return (
		<div className="mx-auto w-full max-w-[460px] px-5 py-14 sm:py-20">
			<p className="text-muted">{Found.Inviter ? T("{name} invites you to", { name: Found.Inviter }) : T("You are invited to")}</p>
			<h1 className="mt-1 text-3xl wrap-anywhere">{Community.Name}{Community.IsOfficial && <> <VerifiedMark Label={T("Official community")} /></>}</h1>
			<p className="mt-2 flex items-center gap-2 text-muted"><KindIcon Kind={Community.Kind} className="size-4" />{[T(CommunityKinds[Community.Kind]), Community.Place, T.Count(Community.Members, "{n} member", "{n} members")].filter(Boolean).join(" · ")}</p>
			{Community.Description && <p className="mt-4 whitespace-pre-line">{Community.Description}</p>}
			<div className="mt-7 border-t border-line pt-7">
				{Found.Status === "active" ? (
					<><p className="mb-4 flex items-center gap-2"><Check className="size-5 text-brand" aria-hidden />{T("You are already a member.")}</p><LinkButton Kind="primary" Size="lg" className="w-full" href={`/c/${Community.Slug}`}>{T("Open {name}", { name: Community.Name })}</LinkButton></>
				) : Found.AwaitsEmail ? (
					<Notice Tone="amber" Icon={<MailCheck />} Title={T("One step left: confirm your email")} Action={<ResendConfirm />}>{T("Open the link we sent you and you are in. Nobody has to approve you again.")}</Notice>
				) : Found.Status === "pending" && Found.NeedsApproval ? (
					<Notice Tone="brand" Icon={<Hourglass />} Title={T("Your request is with the administrators")}>{T("We will let you know as soon as they answer.")} <Link href="/home" className="font-medium underline underline-offset-2">{T("Go home")}</Link></Notice>
				) : Found.Status === "banned" ? (
					<Notice Tone="danger" Action={<LinkButton Size="sm" href="/settings/appeals">{T("See the reason")}</LinkButton>}>{T("You were banned from this community. You can read why and appeal.")}</Notice>
				) : Viewer ? (
					<AcceptButton Code={Found.Code} Name={Community.Name} NeedsApproval={Found.NeedsApproval} AsksHome={Found.AsksHome} />
				) : (
					<>
						<div className="space-y-2.5"><LinkButton Kind="primary" Size="lg" className="w-full" href={`/register${Next}`}>{T("Create an account")}</LinkButton><LinkButton Size="lg" className="w-full" href={`/login${Next}`}>{T("I already have one")}</LinkButton></div>
						<p className="mt-4 flex items-start gap-2 text-sm text-muted"><LinkIcon className="mt-0.5 size-4 shrink-0" aria-hidden />{T("We keep your invitation while you sign up. It is free, and your address is never shown to anyone.")}</p>
					</>
				)}
			</div>
		</div>
	);
}
