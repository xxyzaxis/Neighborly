import { CircleCheck, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ClaimForm, WaitingClaim } from "@/features/business/manage-forms";
import { GetT } from "@/server/i18n";
import { GetBusiness, GetMyClaim } from "@/server/services/businesses";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, Notice, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Claim a business") };
}

export default async function ClaimPage(Props: { params: Promise<{ Slug: string }> }) {
	const [Viewer, T, Business] = await Promise.all([RequirePageViewer(), GetT(), GetBusiness((await Props.params).Slug)]);
	if (!Business) notFound();
	if (Business.OwnerId === Viewer.Id) redirect(`/directory/${Business.Slug}/manage`);
	const Claim = await GetMyClaim(Viewer, Business.Id);
	const Back = { Href: `/directory/${Business.Slug}`, Label: Business.Name };
	return (
		<div className="mx-auto max-w-xl">
			<PageHeader Back={Back} Title={T("Claim {name}", { name: Business.Name })} Description={T("Claiming is free. Once we confirm you run the business, you can edit the page, set hours, and reply to reviews.")} />
			{Claim?.Status === "rejected" && <Notice Tone="amber" className="mb-5" Title={T("Your last request was not approved")}>{T(Claim.DecisionNote)}</Notice>}
			{Business.OwnerId ? (
				<Empty Icon={<CircleCheck />} Title={T("This business already has an owner")} Text={T("If that is a mistake, contact support and tell us what happened.")} Action={<LinkButton href={Back.Href}>{T("Back to the business")}</LinkButton>} />
			) : Claim?.Status === "pending" ? (
				<div className="space-y-6">
					<Notice Icon={<Clock aria-hidden />} Title={T("We are checking your request")}>{T("Sent on {date}. A person reads every request, so it can take several days, and we cannot promise an exact date. You will get a notification when it is decided.", { date: FormatDate(Claim.CreatedAt, T.Language, { dateStyle: "long" }) })} {Claim.HasDocument ? T("A document is attached.") : T("No document is attached. One usually makes the check easier.")}</Notice>
					<WaitingClaim BusinessId={Business.Id} HasDocument={Claim.HasDocument} />
					<p className="border-t border-line pt-4 text-sm text-muted">{T("Waiting too long, or something changed?")} <Link href="/support?topic=business" className="font-medium text-brand-ink underline underline-offset-2">{T("Write to support")}</Link></p>
				</div>
			) : <ClaimForm BusinessId={Business.Id} Slug={Business.Slug} />}
		</div>
	);
}
