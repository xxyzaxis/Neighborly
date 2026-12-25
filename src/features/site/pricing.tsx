"use client";

import { Check, Minus } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { BusinessPlans, CommunityPlans, type CommunityEntitlements, type CommunityPlan } from "@/lib/plans";
import { LinkButton } from "@/ui/button";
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
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-4">
				<h2 className="text-2xl tracking-tight sm:text-3xl">{T("For communities")}</h2>
				<div role="radiogroup" onKeyDown={MoveRadio} aria-label={T("Billing period")} className="flex rounded-md border border-line bg-surface p-1">
					{[[false, T("Monthly")], [true, T("Yearly, two months free")]].map(([Value, Label]) => <button key={String(Value)} type="button" role="radio" tabIndex={IsYearly === Value ? 0 : -1} aria-checked={IsYearly === Value} onClick={() => SetIsYearly(Boolean(Value))} className={Cx("h-9 rounded-sm px-3 text-sm font-medium pointer-coarse:h-11", IsYearly === Value ? "bg-brand-soft text-brand-ink" : "text-muted hover:text-ink")}>{Label}</button>)}
				</div>
			</div>
			<ul className="mt-6 divide-y divide-line border-y border-line lg:hidden">
				{Shown.map((Key) => {
					const Plan = CommunityPlans[Key];
					const { Amount, Note } = Price(Plan);
					return (
						<li key={Key} className="py-6">
							<div className="flex items-baseline justify-between gap-4"><h3 className="text-lg">{Plan.Name}</h3><p className="text-right"><span className="text-xl font-semibold">{Amount}</span><span className="block text-sm text-muted">{Note}</span></p></div>
							<p className="text-muted">{T(Plan.Audience)}</p>
							<ul className="mt-3 space-y-1.5">{Rows.filter(([, Name]) => Plan.Entitlements[Name]).map(([Label, Name]) => <li key={Name} className="flex items-center gap-2.5"><Check className="size-4 shrink-0 text-brand" aria-hidden /><span>{Label}{typeof Plan.Entitlements[Name] === "number" && <span className="text-muted">, {Say(Plan.Entitlements[Name])}</span>}</span></li>)}</ul>
							<Start Plan={Key} Href={Props.StartHref} className="mt-5 w-full" />
						</li>
					);
				})}
			</ul>
			<table className="mt-8 hidden w-full table-fixed text-left lg:table">
				<caption className="sr-only">{T("Community plans compared")}</caption>
				<thead>
					<tr className="align-top">
						<td className="w-[24%] pr-6 pb-6 text-muted">{T("Everything residents use every day is in every plan, the free one too: posts, events, marketplace, help, messages, polls, issue reports, and official announcements.")}</td>
						{Shown.map((Key) => {
							const { Amount, Note } = Price(CommunityPlans[Key]);
							return (
								<th key={Key} scope="col" className="border-l border-line px-4 pb-6 font-normal">
									<span className="block font-semibold">{CommunityPlans[Key].Name}</span>
									<span className={Cx("mt-3 flex h-9 items-end font-semibold tracking-tight", CommunityPlans[Key].MonthCents === null ? "text-lg" : "text-2xl")}>{Amount}</span>
									<span className="block min-h-10 text-sm text-muted">{Note}</span>
									<span className="mt-1 block min-h-15 text-sm text-muted">{T(CommunityPlans[Key].Audience)}</span>
									<Start Plan={Key} Href={Props.StartHref} className="mt-3 w-full px-2!" />
								</th>
							);
						})}
					</tr>
				</thead>
				<tbody>{Rows.map(([Label, Name]) => <tr key={Name} className="border-t border-line"><th scope="row" className="py-3 pr-6 font-medium">{Label}</th>{Shown.map((Key) => <td key={Key} className="border-l border-line px-4 py-3 tabular-nums">{Say(CommunityPlans[Key].Entitlements[Name])}</td>)}</tr>)}</tbody>
			</table>

			<h2 className="mt-20 text-2xl tracking-tight sm:text-3xl">{T("For local businesses")}</h2>
			<div className="mt-6 grid gap-x-12 gap-y-8 sm:grid-cols-2">
				{(["business_free", "business_pro"] as const).map((Key) => {
					const Plan = BusinessPlans[Key];
					const { Amount, Note } = Price(Plan);
					const Points = [T("Page in the directory with hours, contacts, and reviews"), T("Up to {n} photos in the gallery", { n: Plan.Entitlements.GalleryImages }), T("Up to {n} services with prices", { n: Plan.Entitlements.Services }), Plan.Entitlements.Updates && T("News for people nearby"), Plan.Entitlements.Analytics && T("How many people viewed and contacted you"), Plan.Entitlements.Featured && T("Labeled featured place in the directory")].filter(Boolean);
					return (
						<section key={Key} className="border-t border-line-strong/60 pt-5">
							<div className="flex items-baseline justify-between gap-4"><h3 className="text-lg">{Key === "business_free" ? T(Plan.Name) : Plan.Name}</h3><p className="text-right"><span className="text-xl font-semibold">{Amount}</span> <span className="text-sm text-muted">{Note}</span></p></div>
							<ul className="mt-4 space-y-2">{Points.map((Point) => <li key={String(Point)} className="flex gap-2.5"><Check className="mt-1 size-4 shrink-0 text-brand" aria-hidden />{Point}</li>)}</ul>
						</section>
					);
				})}
			</div>
		</>
	);
}

function Start(Props: { Plan: CommunityPlan; Href: string; className: string }) {
	const T = useT();
	if (Props.Plan === "municipal") return <LinkButton href="/support?topic=organization" className={Props.className}>{T("Write to us")}</LinkButton>;
	return <LinkButton href={Props.Plan === "organization" ? "/organizations/new" : Props.Href} Kind={Props.Plan === "free" ? "primary" : "secondary"} className={Props.className}>{Props.Plan === "free" ? T("Start for free") : T("Start")}</LinkButton>;
}
