"use client";

import { Check, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { BusinessPlans, CommunityPlans, type CommunityEntitlements, type CommunityPlan } from "@/lib/plans";
import { Cx } from "@/ui/cx";
import { MoveRadio } from "@/ui/form";
import { FormatPrice } from "@/ui/time";

const Shown: CommunityPlan[] = ["free", "pro", "plus", "organization", "municipal"];

export function Pricing(Props: { StartHref: string; IsOpen: boolean }) {
	const T = useT();
	const [IsYearly, SetIsYearly] = useState(false);
	const Price = (Plan: { MonthCents: number | null; YearCents: number | null }) => {
		if (Plan.MonthCents === null || Plan.YearCents === null) return { Amount: T("By agreement"), Note: T("depends on size") };
		if (Plan.MonthCents === 0) return { Amount: FormatPrice(0, T.Language), Note: T("with no time limit") };
		return IsYearly ? { Amount: FormatPrice(Plan.YearCents, T.Language), Note: T("a year, {price} a month", { price: FormatPrice(Math.round(Plan.YearCents / 12), T.Language) }) } : { Amount: FormatPrice(Plan.MonthCents, T.Language), Note: T("a month") };
	};
	const Rows: [string, keyof CommunityEntitlements][] = [
		[T("Administrators"), "Admins"],
		[T("Moderators"), "Moderators"],
		[T("Scheduled announcements"), "ScheduledAnnouncements"],
		[T("Detailed analytics"), "Analytics"],
		[T("Exports"), "Exports"],
		[T("Cover, color, and shortcuts"), "Branding"],
		[T("Invite a list of members"), "MemberImport"],
		[T("Advanced moderation"), "AdvancedModeration"],
		[T("Booking shared rooms and equipment"), "Facilities"],
		[T("Priority support"), "PrioritySupport"],
		[T("Several communities under one organization"), "LinkedCommunities"],
	];
	const Say = (Value: number | boolean) => (typeof Value === "number" ? T("up to {n}", { n: Value }) : Value ? <Check className="size-[18px] text-brand" role="img" aria-label={T("Included")} /> : <Minus className="size-4 text-line-strong/60" role="img" aria-label={T("Not included")} />);
	const Row = (Key: CommunityPlan, After: CommunityPlan | null, Text: string) => {
		const { Amount, Note } = Price(CommunityPlans[Key]);
		const [Own, Before] = [CommunityPlans[Key].Entitlements, After && CommunityPlans[After].Entitlements];
		const Adds = Rows.filter(([, Name]) => Own[Name] === true && !Before?.[Name]).map(([Label]) => Label);
		return (
			<li key={Key}>
				<div><h3>{CommunityPlans[Key].Name}</h3><p className="mt-1 text-[0.9688rem] text-muted">{T(CommunityPlans[Key].Audience)}</p></div>
				<div className="is-adds">
					<p>{Text}</p>
					{Before && <p className="mt-2.5"><strong>{T("Everything in {plan}", { plan: CommunityPlans[After!].Name })}</strong>{Adds.length > 0 && <>, {T("plus:")} {Adds.join(" · ")}</>}</p>}
					<p className="mt-2.5 text-sm">{T("Up to {admins} administrators and {moderators} moderators", { admins: Own.Admins, moderators: Own.Moderators })}</p>
				</div>
				<div className="is-cost"><p className={Cx("is-price", CommunityPlans[Key].MonthCents === null && "is-words")}>{Amount}</p><p className="mt-1.5 mb-3 text-sm text-muted">{Note}</p><Start Plan={Key} Href={Props.StartHref} IsOpen={Props.IsOpen} /></div>
			</li>
		);
	};
	return (
		<>
			<div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
				<h2>{T("For communities")}</h2>
				<div role="radiogroup" onKeyDown={MoveRadio} aria-label={T("Billing period")} className="site-switch">
					{[[false, T("Monthly")], [true, T("Yearly, two months free")]].map(([Value, Label]) => <button key={String(Value)} type="button" role="radio" tabIndex={IsYearly === Value ? 0 : -1} aria-checked={IsYearly === Value} onClick={() => SetIsYearly(Boolean(Value))}>{Label}</button>)}
				</div>
			</div>
			<p className="mt-4 max-w-prose text-muted">{T("Everything residents use every day is in every plan, the free one too: posts, events, marketplace, help, messages, polls, issue reports, and official announcements.")}</p>
			<ul className="site-tariff">
				{Row("free", null, T("Your building or street runs itself, with read counts, reports, events, and polls."))}
				{Row("pro", "free", T("When you want to book the laundry, schedule notices, invite from a list, or export records for a meeting."))}
				{Row("plus", "pro", T("The same tools for more administrators, with priority support."))}
				{Row("organization", "plus", T("One Organization plan covers every community you link, however many. One announcement goes to all of them, and the buildings need no plan of their own."))}
				{Row("municipal", "organization", T("We agree on the scope first and then on the price."))}
			</ul>

			<details className="site-compare">
				<summary>{T("Compare every plan line by line")}<Plus className="size-5" aria-hidden /></summary>
				<p className="pb-3 text-sm text-muted min-[900px]:hidden">{T("Swipe sideways to see more plans.")}</p>
				<div className="overflow-x-auto pb-6" tabIndex={0} role="region" aria-label={T("Community plans compared")}>
					<table>
						<caption className="sr-only">{T("Community plans compared")}</caption>
						<thead><tr><td className="w-[26%]" />{Shown.map((Key) => <th key={Key} scope="col">{CommunityPlans[Key].Name}<span className="block text-sm font-normal text-muted">{Price(CommunityPlans[Key]).Amount}</span></th>)}</tr></thead>
						<tbody>{Rows.map(([Label, Name]) => <tr key={Name}><th scope="row">{Label}</th>{Shown.map((Key) => <td key={Key}>{Say(CommunityPlans[Key].Entitlements[Name])}</td>)}</tr>)}</tbody>
					</table>
				</div>
			</details>

			<div id="business" className="mt-[var(--gap-section)] scroll-mt-24">
				<div className="site-awning" aria-hidden />
				<div className="bg-sunken p-[clamp(1.25rem,4vw,3.5rem)]">
					<h2>{T("For local businesses")}</h2>
					<div className="mt-8 grid gap-x-14 gap-y-10 md:grid-cols-2">
						{(["business_free", "business_pro"] as const).map((Key) => {
							const Plan = BusinessPlans[Key];
							const { Amount, Note } = Price(Plan);
							const Lines = [T("Page in the directory with hours, contacts, and reviews"), T.Count(Plan.Entitlements.GalleryImages, "Up to {n} photo in the gallery", "Up to {n} photos in the gallery"), T.Count(Plan.Entitlements.Services, "Up to {n} service with prices", "Up to {n} services with prices"), Plan.Entitlements.Updates && T("News for people nearby"), Plan.Entitlements.Analytics && T("How many people viewed and contacted you"), Plan.Entitlements.Featured && T("Labeled featured place in the directory")].filter(Boolean);
							return (
								<section key={Key} className="border-t-[3px] border-ink pt-4">
									<div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3>{Key === "business_free" ? T(Plan.Name) : Plan.Name}</h3><p className="min-[560px]:text-right"><span className="site-serif text-[2rem] [font-variant-numeric:lining-nums]">{Amount}</span> <span className="block text-sm text-muted">{Note}</span></p></div>
									<ul className="mt-5 space-y-2">{Lines.map((Line) => <li key={String(Line)} className="flex gap-2.5"><Check className="mt-1 size-4 shrink-0 text-brand" aria-hidden />{Line}</li>)}</ul>
								</section>
							);
						})}
					</div>
					<Link href="/directory/new" className="site-press mt-9">{T("Add your business")}</Link>
				</div>
			</div>
		</>
	);
}

function Start(Props: { Plan: CommunityPlan; Href: string; IsOpen: boolean }) {
	const T = useT();
	if (Props.Plan === "free") return <Link href={Props.Href} className="site-press">{T("Start for free")}</Link>;
	if (Props.Plan === "municipal") return <Link href="/support?topic=organization" className="site-go">{T("Write to us")}</Link>;
	if (Props.Plan === "organization") return <Link href="/organizations/new" className="site-go">{T("Set up an organization")}</Link>;
	return Props.IsOpen ? <Link href={Props.Href} className="site-go">{T("Start")}</Link> : <p className="text-sm text-muted">{T("Start free now, add it once it is on sale")}</p>;
}
