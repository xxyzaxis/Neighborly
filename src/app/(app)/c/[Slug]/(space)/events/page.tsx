import { CalendarDays, CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LoadCommunity } from "@/features/community/load";
import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { ListUpcoming } from "@/server/services/communities";
import { LinkButton } from "@/ui/button";
import { Badge, Empty } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Events")}, ${(await LoadCommunity((await Props.params).Slug)).Card.Name}` };
}

export default async function CommunityEventsPage(Props: PageProps) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Events = await ListUpcoming(Viewer, Card.Id, 50);
	const New = `/events/new?community=${Card.Id}`;
	if (Events.length === 0) return <Empty Icon={<CalendarDays />} Title={T("Nothing planned yet")} Text={T("Coffee in the courtyard counts. Suggest a day and see who comes.")} Action={<LinkButton Kind="primary" href={New} Icon={<CalendarPlus />}>{T("Plan an event")}</LinkButton>} />;
	return (
		<div className="max-w-[760px]">
			<ul className="divide-y divide-line">
				{Events.map((Item) => (
					<li key={Item.Id} className="relative flex gap-5 py-4">
						<p className="w-14 shrink-0 text-center"><span className="block text-2xl leading-tight font-semibold">{FormatDate(Item.StartsAt, T.Language, { day: "numeric" }).replace(".", "")}</span><span className="block text-sm text-muted">{FormatDate(Item.StartsAt, T.Language, { month: "short" })}</span></p>
						<div className="min-w-0">
							<h2 className="text-base"><Link lang={LangOf(Item.Title, T.Language)} href={`/events/${Item.Id}`} className={Item.IsCancelled ? "line-through" : "hover:underline"}>{Item.Title}</Link></h2>
							<p className="text-sm text-muted">{[FormatDate(Item.StartsAt, T.Language, { weekday: "long", hour: "numeric", minute: "2-digit" }), Item.Venue].filter(Boolean).join(" · ")}</p>
							<p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">{Item.IsCancelled && <Badge Tone="danger">{T("Cancelled")}</Badge>}{Item.IsOfficial && <Badge Tone="sky">{T("Official")}</Badge>}{Item.Mine === "going" && <span data-accent="green" className="contents"><Badge Tone="brand">{T("You are going")}</Badge></span>}{Item.Going > 0 && T.Count(Item.Going, "{n} going", "{n} are going")}</p>
						</div>
					</li>
				))}
			</ul>
			<div className="mt-5"><LinkButton href={New} Icon={<CalendarPlus />}>{T("Plan an event")}</LinkButton></div>
		</div>
	);
}
