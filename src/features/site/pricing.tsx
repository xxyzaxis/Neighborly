"use client";

import { Check, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import { BusinessPlans, CommunityPlans, type CommunityEntitlements, type CommunityPlan } from "@/lib/plans";
import { Cx } from "@/ui/cx";
import { MoveRadio } from "@/ui/form";
import { FormatPrice } from "@/ui/time";

const Shown: CommunityPlan[] = ["free", "pro", "plus", "organization", "municipal"];

export function Pricing(Props: { StartHref: string }) {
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
	const Points = (Key: CommunityPlan) => Rows.filter(([, Name]) => CommunityPlans[Key].Entitlements[Name]).map(([Label, Name]) => <li key={Name}><Check className="size-4 text-brand" aria-hidden /><span>{Label}{typeof CommunityPlans[Key].Entitlements[Name] === "number" && <span className="text-muted">, {Say(CommunityPlans[Key].Entitlements[Name])}</span>}</span></li>);
	const Card = (Key: CommunityPlan, Text: ReactNode, IsMain = false) => {
		const { Amount, Note } = Price(CommunityPlans[Key]);
		return (
			<section className={Cx("site-plan", IsMain && "is-main")} data-night={IsMain || undefined}>
				<h3>{CommunityPlans[Key].Name}</h3>
				<p className="mt-1.5 text-[0.9688rem] text-muted">{Text}</p>
				<p className={Cx("is-price", CommunityPlans[Key].MonthCents === null && "is-words")}>{Amount}</p>
				<p className="mt-1.5 text-sm text-muted">{Note}</p>
				<ul>{Points(Key)}</ul>
				<Start Plan={Key} Href={Props.StartHref} IsMain={IsMain} />
			</section>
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
			<div className="site-plans is-three">
				{Card("free", T("Your building or street runs itself, with read counts, reports, events, and polls."))}
				{Card("pro", T("When you want to book the laundry, schedule notices, invite from a list, or export records for a meeting."), true)}
				{Card("plus", T("The same tools for more administrators, with priority support."))}
			</div>

			<h2 className="mt-[var(--gap-section)] text-[clamp(1.875rem,1.3rem+2vw,3rem)]!">{T("For several buildings, or a whole town")}</h2>
			<div className="site-plans is-two">
				{Card("organization", T("One Organization plan covers every community you link, however many. One announcement goes to all of them, and the buildings need no plan of their own."), true)}
				{Card("municipal", T("We agree on the scope first and then on the price."))}
			</div>

			<details className="site-compare">
				<summary>{T("Compare every plan line by line")}<Plus className="size-5" aria-hidden /></summary>
				<div className="overflow-x-auto pb-6" tabIndex={0} role="region" aria-label={T("Community plans compared")}>
					<table>
						<caption className="sr-only">{T("Community plans compared")}</caption>
						<thead><tr><td className="w-[26%]" />{Shown.map((Key) => <th key={Key} scope="col">{CommunityPlans[Key].Name}<span className="block text-sm font-normal text-muted">{Price(CommunityPlans[Key]).Amount}</span></th>)}</tr></thead>
						<tbody>{Rows.map(([Label, Name]) => <tr key={Name}><th scope="row">{Label}</th>{Shown.map((Key) => <td key={Key}>{Say(CommunityPlans[Key].Entitlements[Name])}</td>)}</tr>)}</tbody>
					</table>
				</div>
			</details>

			<div className="mt-[var(--gap-section)]">
				<div className="site-awning" aria-hidden />
				<div className="bg-sunken p-[clamp(1.25rem,4vw,3.5rem)]">
					<h2>{T("For local businesses")}</h2>
					<div className="mt-8 grid gap-x-14 gap-y-10 md:grid-cols-2">
						{(["business_free", "business_pro"] as const).map((Key) => {
							const Plan = BusinessPlans[Key];
							const { Amount, Note } = Price(Plan);
							const Lines = [T("Page in the directory with hours, contacts, and reviews"), T("Up to {n} photos in the gallery", { n: Plan.Entitlements.GalleryImages }), T("Up to {n} services with prices", { n: Plan.Entitlements.Services }), Plan.Entitlements.Updates && T("News for people nearby"), Plan.Entitlements.Analytics && T("How many people viewed and contacted you"), Plan.Entitlements.Featured && T("Labeled featured place in the directory")].filter(Boolean);
							return (
								<section key={Key} className="border-t-[3px] border-ink pt-4">
									<div className="flex items-baseline justify-between gap-4"><h3>{Key === "business_free" ? T(Plan.Name) : Plan.Name}</h3><p className="text-right"><span className="site-serif text-[2rem] [font-variant-numeric:lining-nums]">{Amount}</span> <span className="block text-sm text-muted">{Note}</span></p></div>
									<ul className="mt-5 space-y-2">{Lines.map((Line) => <li key={String(Line)} className="flex gap-2.5"><Check className="mt-1 size-4 shrink-0 text-brand" aria-hidden />{Line}</li>)}</ul>
								</section>
							);
						})}
					</div>
				</div>
			</div>
		</>
	);
}

function Start(Props: { Plan: CommunityPlan; Href: string; IsMain: boolean }) {
	const T = useT();
	const Href = Props.Plan === "municipal" ? "/support?topic=organization" : Props.Plan === "organization" ? "/organizations/new" : Props.Href;
	return <Link href={Href} className={Cx("mt-auto", Props.IsMain ? "site-press site-press-lamp" : Props.Plan === "free" ? "site-press" : "site-go self-start")}>{Props.Plan === "municipal" ? T("Write to us") : Props.Plan === "free" ? T("Start for free") : T("Start")}</Link>;
}
