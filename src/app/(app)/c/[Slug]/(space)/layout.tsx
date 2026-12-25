import { Ban, Lock, SlidersHorizontal, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { InviteButton } from "@/features/community/invite-tools";
import { JoinButton } from "@/features/community/join-button";
import { KindIcon, PrivacyLabel } from "@/features/community/labels";
import { LoadCommunity } from "@/features/community/load";
import { MemberMenu } from "@/features/community/member-menu";
import { CommunityTabs } from "@/features/community/tabs";
import { LeftBehind, RequestPanel } from "@/features/community/waiting";
import { LangOf } from "@/features/feed/text";
import { CommunityKinds } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Avatar, BackLink, Notice, Picture, VerifiedMark } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function CommunityLayout(Props: { params: Promise<{ Slug: string }>; children: ReactNode }) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Card, Status, Request, Past, Left, Member } = await LoadCommunity(Slug);
	const Facts = [T(CommunityKinds[Card.Kind]), Card.PlaceName, T.Count(Card.Members, "{n} member", "{n} members")].filter(Boolean).join(" · ");
	if (!Member) {
		return (
			<div className="mx-auto max-w-[620px]">
				<BackLink Href="/communities" Label={T("Communities")} />
				<div className="mt-4 border-b border-line pb-7">
					<span className="mb-4 flex size-14 items-center justify-center rounded-lg bg-brand-soft text-brand-ink"><KindIcon Kind={Card.Kind} className="size-6" /></span>
					<h1 className="text-3xl wrap-anywhere">{Card.Name}{Card.IsOfficial && <> <VerifiedMark Label={T("Official community")} /></>}</h1>
					<p className="mt-1.5 text-muted">{Facts}</p>
					{Card.Description && <p lang={LangOf(Card.Description, T.Language)} className="mt-4 whitespace-pre-line">{Card.Description}</p>}
				</div>
				<div className="flex flex-wrap items-center justify-between gap-4 pt-5">
					{Status === "banned" ? (
						<Notice Tone="danger" Icon={<Ban />} className="w-full" Action={<LinkButton Size="sm" href="/settings/appeals">{T("See the reason")}</LinkButton>}>{T("You were banned from this community. You can read why and appeal.")}</Notice>
					) : Request ? (
						<RequestPanel CommunityId={Card.Id} Name={Card.Name} IsBuilding={Card.Kind === "building"} Request={Request} />
					) : (
						<>
							{Past && (
								<Notice className="w-full" Title={Past.Kind === "moved_out" ? T("Your membership ended because you moved out") : Past.Kind === "removed" ? T("You were removed from this community") : T("Your request was declined on {date}", { date: FormatDate(Past.EndedAt, T.Language) })} Action={Past.Kind === "removed" && <LinkButton Size="sm" href="/settings/appeals">{T("See the reason")}</LinkButton>}>
									{Past.Reason && <p lang={LangOf(Past.Reason, T.Language)} className="mb-1 whitespace-pre-line">{Past.Reason}</p>}
									<p>{Past.Kind === "moved_out" ? T("Thank you for being a neighbor. If this is a mistake, write to the administrators and ask to come back.") : T("If this is a mistake, write to the administrators and ask again. An administrator decides, also when you have a code.")}</p>
								</Notice>
							)}
							<p className="flex items-center gap-2 text-sm text-muted">{Card.Privacy === "private" ? <Lock className="size-4" aria-hidden /> : <Users className="size-4" aria-hidden />}{PrivacyLabel(T, Card.Privacy)}. {T("Only members see posts and people.")}</p>
							<JoinButton CommunityId={Card.Id} Slug={Card.Slug} Name={Card.Name} Kind={Card.Kind} IsPublic={Card.Privacy === "public"} Status={null} IsAgain={Past !== null} IsLead />
						</>
					)}
				</div>
				{!Status && !Past && Card.Privacy !== "public" && <p className="mt-3 text-sm text-muted">{T("Do you have a code from a poster or a neighbor?")} <Link href="/join" className="font-medium text-brand-ink underline underline-offset-2">{T("Enter it here")}</Link></p>}
				{Left.Posts + Left.Comments > 0 && <LeftBehind CommunityId={Card.Id} Name={Card.Name} {...Left} />}
			</div>
		);
	}
	const CanInvite = Card.Privacy !== "invite" || Member.Role !== "member";
	return (
		<div data-accent={Member.Accent}>
			{Member.CoverId && <Picture MediaId={Member.CoverId} Alt="" IsEager Width={1600} Sizes="(max-width: 700px) 80vw, 1080px" className="mb-5 h-32 w-full rounded-lg bg-sunken object-cover sm:h-48" />}
			<header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
				{Member.LogoId ? <Avatar Name={Card.Name} Image={Member.LogoId} Size="lg" IsSquare /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink"><KindIcon Kind={Card.Kind} className="size-6" /></span>}
				<div className="min-w-0 flex-1 basis-56">
					<h1 className="text-2xl wrap-anywhere">{Card.Name}{Card.IsOfficial && <> <VerifiedMark Label={T("Official community")} /></>}</h1>
					<p className="mt-0.5 text-sm text-muted">{Facts}</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{Member.Role !== "member" && <LinkButton href={`/c/${Card.Slug}/manage`} Icon={<SlidersHorizontal />}>{T("Manage")}</LinkButton>}
					{CanInvite && <InviteButton CommunityId={Card.Id} Name={Card.Name} />}
					<MemberMenu CommunityId={Card.Id} Slug={Card.Slug} Name={Card.Name} IsMuted={Member.IsMuted} IsOwner={Member.Role === "owner"} CanVerifyByEmail={Member.CanVerifyByEmail} NeedsNewInvitation={Card.Privacy !== "public"} />
				</div>
			</header>
			{Member.RestrictedUntil && <Notice Tone="amber" className="mb-4" Action={<LinkButton Size="sm" href="/settings/appeals">{T("See the reason")}</LinkButton>}>{T("You cannot post here until {date}.", { date: FormatDate(Member.RestrictedUntil, T.Language) })}</Notice>}
			{Member.RequiresVerification && !Member.IsVerified && Member.Role === "member" && <Notice Tone="amber" className="mb-4">{Member.CanVerifyByEmail ? T("Only verified residents can post here. You can verify with your email address in the menu above.") : T("Only verified residents can post here. An administrator will verify you, or you can use an invitation from them.")}</Notice>}
			<CommunityTabs Slug={Card.Slug} HasNotices={Card.Kind !== "group"} />
			{Props.children}
		</div>
	);
}
