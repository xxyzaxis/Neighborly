import { Check, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadOwned } from "@/features/business/load";
import { OpenText, RatingText } from "@/features/business/parts";
import { UpgradeNotice } from "@/features/business/upgrade";
import { ViewsChart } from "@/features/business/views-chart";
import { BusinessPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { GetBusinessAnalytics } from "@/server/services/businesses";
import { ListReviews } from "@/server/services/reviews";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Manage business") };
}

export default async function ManagePage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Viewer, Business } = await LoadOwned(Props.params);
	const HasAnalytics = BusinessPlans[Business.Plan].Entitlements.Analytics;
	const [Analytics, Recent] = await Promise.all([HasAnalytics ? GetBusinessAnalytics(Viewer, Business.Id) : null, ListReviews(Viewer, Business.Id, 1, 10)]);
	const Waiting = Recent.Items.filter((Item) => !Item.Reply).slice(0, 3);
	const Base = `/directory/${Business.Slug}/manage`;
	const Steps = [
		{ Label: T("Describe what you do"), IsDone: Business.Description.length > 40, Href: `${Base}/details` },
		{ Label: T("Set opening hours"), IsDone: Object.values(Business.Hours).some(Boolean), Href: `${Base}/details#hours` },
		{ Label: T("Add a cover photo"), IsDone: Business.CoverId !== null, Href: `${Base}/photos` },
		{ Label: T("List services and prices"), IsDone: Business.Services.length > 0, Href: `${Base}/services` },
		{ Label: T("Add a phone number or website"), IsDone: Boolean(Business.Phone || Business.Website), Href: `${Base}/details` },
	];
	const Open = Steps.filter((Step) => !Step.IsDone);
	const Figure = (Label: string, Current: number, Previous: number) => (
		<div key={Label}><p className="text-sm text-muted">{Label}</p><p className="text-2xl font-semibold tabular-nums">{Current}</p><p className="text-sm text-muted">{T("{n} in the 30 days before", { n: Previous })}</p></div>
	);
	return (
		<div className="grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_300px]">
			<div className="min-w-0 space-y-9">
				{Analytics ? (
					<section aria-label={T("Analytics")}>
						<div className="mb-6 grid grid-cols-3 gap-4">{Figure(T("Page views"), Analytics.Current.Views, Analytics.Previous.Views)}{Figure(T("Calls and emails"), Analytics.Current.Contacts, Analytics.Previous.Contacts)}{Figure(T("Website visits"), Analytics.Current.Clicks, Analytics.Previous.Clicks)}</div>
						<ViewsChart Days={Analytics.Days} />
						<p className="mt-2 text-sm text-muted">{T("Each person counts once a day. You never see who visited.")}</p>
					</section>
				) : <UpgradeNotice Slug={Business.Slug} T={T} Title={T("See how many neighbors visit your page")} Text={T("Business Pro shows views, calls, and website visits, adds news for people nearby and a larger gallery, and can feature you in the directory.")} />}
				<section>
					<h2 className="mb-1 text-lg">{T("Reviews waiting for a reply")}</h2>
					{Waiting.length > 0 ? (
						<ul className="divide-y divide-line">{Waiting.map((Item) => <li key={Item.Id}><Link href={`/directory/${Business.Slug}#reviews`} className="flex items-center gap-3 py-3 hover:text-brand-ink"><span className="min-w-0 flex-1"><span className="block font-medium">{Item.Author.Name}, {T.Count(Item.Rating, "{n} star", "{n} stars")}</span><span className="block truncate text-sm text-muted">{Item.Body || T("Rating without text")}</span></span><ChevronRight className="size-4 text-muted" aria-hidden /></Link></li>)}</ul>
					) : <p className="text-muted">{Business.RatingCount > 0 ? T("You have replied to all recent reviews.") : T("No reviews yet. They appear here when neighbors write them.")}</p>}
				</section>
			</div>
			<aside className="space-y-7 max-lg:row-start-1">
				<section>
					<h2 className="mb-1 text-lg">{T("Right now")}</h2>
					<p><RatingText Sum={Business.RatingSum} Count={Business.RatingCount} T={T} /></p>
					<OpenText Hours={Business.Hours} Exceptions={Business.HourExceptions} T={T} className="block" />
				</section>
				{Open.length > 0 && (
					<section>
						<h2 className="text-lg">{T("Complete your page")}</h2>
						<p className="mb-1 text-sm text-muted">{T("{n} of {total} done", { n: Steps.length - Open.length, total: Steps.length })}</p>
						<ul>{Steps.map((Step) => <li key={Step.Label}>{Step.IsDone ? <span className="flex min-h-10 items-center gap-2 text-muted"><Check className="size-4 text-brand" aria-label={T("Done")} />{Step.Label}</span> : <Link href={Step.Href} className="flex min-h-10 items-center gap-2 font-medium hover:text-brand-ink pointer-coarse:min-h-11"><span aria-hidden className="mx-0.5 size-3 rounded-full border border-line-strong" />{Step.Label}</Link>}</li>)}</ul>
					</section>
				)}
			</aside>
		</div>
	);
}
