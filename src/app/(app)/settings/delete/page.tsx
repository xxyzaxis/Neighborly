import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteForm, Section } from "@/features/account/settings";
import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { HasPassword, PlanDeletion } from "@/server/services/account";
import { RequirePageViewer } from "@/server/session";
import { Notice, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Delete your account") };
}

export default async function DeletePage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const [Plan, IsPasswordSet] = await Promise.all([PlanDeletion(Viewer), HasPassword(Viewer)]);
	const Say = { community: T("You are the only owner and it has other members. Make someone else an owner, or close the community."), organization: T("You are the only owner. Make a colleague an owner, or remove the organization."), subscription: T("A paid plan is still running. Cancel it, or ask another administrator to take over the payments.") };
	const Go = { community: T("Open members"), organization: T("Open organization"), subscription: T("Open billing") };
	const { Posts, Comments, Listings } = Plan.Counts;
	const Lost = [Posts > 0 && T.Count(Posts, "{n} post", "{n} posts"), Comments > 0 && T.Count(Comments, "{n} comment", "{n} comments"), Listings > 0 && T.Count(Listings, "{n} listing", "{n} listings")].filter(Boolean).join(", ");
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Delete your account")} Back={{ Href: "/settings/data", Label: T("Your data") }} />
			{Plan.Blockers.length > 0 ? (
				<>
					<Notice Tone="amber" Icon={<CircleAlert />} Title={T("Something needs a new owner first")}>{T("Other people depend on it, so we do not remove it without you deciding. When the list is empty, you can delete your account here.")}</Notice>
					<ul className="mt-4 divide-y divide-line border-y border-line">
						{Plan.Blockers.map((Item) => (
							<li key={`${Item.Kind}-${Item.Href}`} className="py-4">
								<p className="font-medium">{Item.Name}</p>
								<p className="mt-0.5 text-muted">{Say[Item.Kind]}</p>
								<Link href={Item.Href} className="mt-1 inline-flex min-h-9 items-center font-medium text-brand-ink underline underline-offset-2 pointer-coarse:min-h-11">{Go[Item.Kind]}</Link>
							</li>
						))}
					</ul>
				</>
			) : (
				<>
					<Section Title={T("What is erased")}>
						<ul className="list-disc space-y-1.5 pl-5">
							<li>{T("Your profile, email, password, devices, and settings")}</li>
							{Lost && <li>{T("What you wrote: {list}", { list: Lost })}</li>}
							<li>{T("Your photos, help requests, reviews, votes, bookings, and saved items")}</li>
							{Plan.Businesses.length > 0 && <li>{T("Your business pages: {list}", { list: Plan.Businesses.map((Item) => Item.Name).join(", ") })}</li>}
							{Plan.ClosingCommunities.length + Plan.ClosingOrganizations.length > 0 && <li>{T("These have no other members and will be closed: {list}", { list: [...Plan.ClosingCommunities, ...Plan.ClosingOrganizations].map((Item) => Item.Name).join(", ") })}</li>}
						</ul>
					</Section>
					<Section Title={T("What stays, without your name")}>
						<ul className="list-disc space-y-1.5 pl-5">
							<li>{T("Messages you sent, in the other person's inbox, without the photos")}</li>
							<li>{T("Official announcements, issue reports, and past events, because the community relies on them")}</li>
							<li>{T("Reports about you with the reported text, and decisions about you, until 12 months after they are closed")}</li>
							<li>{T("Invoices we must keep by law, and the log of administrator actions")}</li>
						</ul>
					</Section>
					{Plan.Events.length > 0 && (
						<Section Title={T("Your upcoming events will be cancelled")} Text={T("People who said they are coming will be told. To keep an event, ask an administrator to take it over first.")}>
							<ul className="divide-y divide-line border-y border-line">{Plan.Events.slice(0, 12).map((Item) => <li key={Item.Id} className="flex flex-wrap justify-between gap-x-4 py-2.5"><Link lang={LangOf(Item.Title, T.Language)} href={`/events/${Item.Id}`} className="font-medium hover:underline">{Item.Title}</Link><span className="text-muted">{FormatDate(Item.StartsAt, T.Language)}</span></li>)}</ul>
							{Plan.Events.length > 12 && <p className="mt-2 text-sm text-muted">{T("and {n} more", { n: Plan.Events.length - 12 })}</p>}
						</Section>
					)}
					{Plan.Loans.length > 0 && <Section Title={T("Things on loan right now")} Text={T("Return or collect them first if you can. The other person will be told that you left.")}><ul className="list-disc pl-5">{Plan.Loans.map((Item) => <li key={Item.Id}>{Item.Title}</li>)}</ul></Section>}
					<Section Title={T("Confirm")} Text={T("This happens right away and cannot be undone. Download your data first if you want to keep it.")}><DeleteForm HasPassword={IsPasswordSet} /></Section>
				</>
			)}
		</div>
	);
}
