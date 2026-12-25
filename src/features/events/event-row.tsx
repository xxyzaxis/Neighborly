import { HandHelping, Info, Landmark, MapPin, Repeat, Sparkles, Users } from "lucide-react";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import type { Translate } from "@/i18n";
import { EventCategories } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import type { ListedEvent } from "@/server/services/events";
import { Cx } from "@/ui/cx";
import { Badge, Picture } from "@/ui/display";

import { DateLeaf } from "./date-leaf";
import { DayOf, FormatDay, FormatHours } from "./when";

export async function EventBadges(Props: { Event: Pick<ListedEvent, "IsCancelled" | "IsClaimingOfficial" | "IsOfficial" | "NeedsVolunteers" | "MyStatus"> }) {
	const T = await GetT();
	const { Event } = Props;
	if (Event.IsCancelled) return <Badge Tone="danger">{T("Cancelled")}</Badge>;
	return (
		<>
			{Event.MyStatus === "going" && <span data-accent="green" className="contents"><Badge Tone="brand">{T("You are going")}</Badge></span>}
			{Event.MyStatus === "maybe" && <Badge>{T("You might go")}</Badge>}
			{Event.MyStatus === "waitlist" && <Badge Tone="amber">{T("On the waitlist")}</Badge>}
			{Event.IsClaimingOfficial && <Badge><Info aria-hidden />{T("Not an official notice")}</Badge>}
			{Event.IsOfficial && <Badge Tone="sky"><Landmark aria-hidden />{T("Official")}</Badge>}
			{Event.NeedsVolunteers && <Badge Tone="clay"><HandHelping aria-hidden />{T("Volunteers needed")}</Badge>}
		</>
	);
}

export function RepeatText(T: Translate, Recurrence: string) {
	return Recurrence === "monthly" ? T("Every month") : Recurrence === "biweekly" ? T("Every two weeks") : T("Every week");
}

export async function EventRow(Props: { Event: ListedEvent; HasCommunity: boolean; IsCollapsed?: boolean }) {
	const T = await GetT();
	const { Event } = Props;
	const HasBadges = Event.IsCancelled || Event.IsOfficial || Event.IsClaimingOfficial || Event.NeedsVolunteers || (Event.MyStatus !== null && Event.MyStatus !== "declined");
	return (
		<article className="group relative -mx-2 flex gap-4 rounded-md px-2 py-3.5 hover:bg-hover">
			<div className="min-w-0 flex-1">
				<p className="text-sm font-medium text-muted tabular-nums">{FormatHours(Event, T.Language)}</p>
				<h3 className={Cx("mt-0.5 text-lg wrap-anywhere", Event.IsCancelled && "text-muted line-through")}>
					<Link lang={LangOf(Event.Title, T.Language)} href={`/events/${Event.Id}`} className="outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-brand">{Event.Title}</Link>
				</h3>
				<p className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-muted">
					<span className="inline-flex min-w-0 items-center gap-1.5"><MapPin className="size-3.5 shrink-0" aria-hidden /><span lang={LangOf(Event.Venue, T.Language)} className="line-clamp-1">{Event.Venue}</span></span>
					<span className="inline-flex items-center gap-1.5"><Users className="size-3.5" aria-hidden />{Event.IsFull ? T("Full, {n} going", { n: Event.Going }) : T.Count(Event.Going, "{n} going", "{n} are going")}</span>
					{Event.MoreDates > 0 && Props.IsCollapsed && <span className="inline-flex items-center gap-1.5"><Repeat className="size-3.5" aria-hidden />{RepeatText(T, Event.Recurrence)}, {T.Count(Event.MoreDates, "{n} more date", "{n} more dates")}</span>}
					{Props.HasCommunity && <span className="line-clamp-1">{Event.CommunityName}</span>}
				</p>
				{HasBadges && <p className="mt-2 flex flex-wrap gap-1.5"><EventBadges Event={Event} /></p>}
			</div>
			{Event.CoverId && <Picture MediaId={Event.CoverId} Alt="" Width={480} className="aspect-[4/3] w-24 shrink-0 self-start rounded-md bg-sunken object-cover sm:w-36" />}
		</article>
	);
}

export async function LeadEvent(Props: { Event: ListedEvent }) {
	const T = await GetT();
	const { Event } = Props;
	const Moment = FormatDay(DayOf(Event), T.Language, { weekday: "long", day: "numeric", month: "long" });
	return (
		<article className="group relative mb-7 grid overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
			{Event.CoverId ? <Picture MediaId={Event.CoverId} Alt="" IsEager className="aspect-[16/9] h-full w-full bg-sunken object-cover sm:aspect-auto sm:min-h-52" /> : <div className="hidden items-center justify-center bg-brand-soft p-8 sm:flex"><DateLeaf Day={DayOf(Event)} Language={T.Language} Size="lg" /></div>}
			<div className="flex flex-col justify-center p-5">
				<p className="mb-2"><Badge Tone="amber"><Sparkles aria-hidden />{T("Featured by {community}", { community: Event.CommunityName })}</Badge></p>
				<p className="text-sm font-medium text-brand-ink first-letter:uppercase"><span className={Event.CoverId ? undefined : "sm:hidden"}>{Moment}, </span>{FormatHours(Event, T.Language)}</p>
				<h2 className="mt-1 text-xl"><Link lang={LangOf(Event.Title, T.Language)} href={`/events/${Event.Id}`} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-brand">{Event.Title}</Link></h2>
				<p lang={LangOf(Event.Venue, T.Language)} className="mt-1.5 text-muted">{Event.Venue}</p>
				<p className="mt-1 text-sm text-muted">{T.Count(Event.Going, "{n} going", "{n} are going")}</p>
				<p className="mt-3 flex flex-wrap items-center gap-1.5"><EventBadges Event={Event} />{!Event.NeedsVolunteers && <Badge>{T(EventCategories[Event.Category as keyof typeof EventCategories] ?? "Event")}</Badge>}</p>
			</div>
		</article>
	);
}
