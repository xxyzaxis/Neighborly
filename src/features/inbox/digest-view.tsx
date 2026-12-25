import { CalendarX2, ChartBar, ChevronRight, CircleCheck, PawPrint, Sprout, TriangleAlert, Wrench } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LangOf } from "@/features/feed/text";
import { GetT } from "@/server/i18n";
import { ListingPrice, type Digest } from "@/server/services/digest";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { BackLink, Badge, Empty, Picture, Tabs } from "@/ui/display";
import { FormatDate } from "@/ui/time";

function Section(Props: { Title: string; Href?: string; Label?: string; children: ReactNode }) {
	return (
		<section className="mt-10">
			<div className="mb-2 flex items-baseline justify-between gap-4">
				<h2 className="text-lg">{Props.Title}</h2>
				{Props.Href && <Link href={Props.Href} className="shrink-0 text-sm font-medium text-brand-ink hover:underline">{Props.Label}</Link>}
			</div>
			{Props.children}
		</section>
	);
}

const ChangeIcons = { issue: Wrench, poll: ChartBar, lost: PawPrint, event: CalendarX2 };

export async function DigestView(Props: { Digest: Digest; Name: string; Frequency: "off" | "daily" | "weekly" }) {
	const T = await GetT();
	const { Digest } = Props;
	const IsDaily = Digest.Period === "daily";
	const [Lead, ...Others] = Digest.Announcements;
	const States = { new: null, opened: T("Opened"), unconfirmed: T("Not confirmed yet"), confirmed: T("Confirmed") };
	const Row = "-mx-3 flex gap-4 rounded-md px-3 py-3.5 transition-colors hover:bg-hover";
	return (
		<article className="mx-auto max-w-2xl">
			<BackLink Href="/notifications" Label={T("Notifications")} />
			<header>
				<h1 className="text-3xl">{IsDaily ? T("Today nearby") : T("Your week nearby")}</h1>
				<p className="mt-1.5 text-muted">
					{FormatDate(Digest.Since, T.Language, { day: "numeric", month: "long" })} – {FormatDate(new Date(), T.Language, { day: "numeric", month: "long" })}
					{Digest.Newcomers > 0 && ` · ${T.Count(Digest.Newcomers, "{n} new neighbor", "{n} new neighbors")}`}
				</p>
			</header>
			<Tabs className="mt-4" Label={T("Period")} Items={[{ Label: T("Week"), Href: "/notifications/digest?period=weekly", IsActive: !IsDaily }, { Label: T("Day"), Href: "/notifications/digest?period=daily", IsActive: IsDaily }]} />
			{Digest.IsEmpty ? (
				<Empty Icon={<Sprout />} Title={T("Nothing you need to know")} Text={IsDaily ? T("It was a quiet day in your communities. We only send the email when there is something to say.") : T("It was a quiet week in your communities. We only send the email when there is something to say.")} Action={<LinkButton href="/home">{T("Go home")}</LinkButton>} />
			) : (
				<>
					{Lead && (
						<Section Title={T("Announcements")}>
							<Link href={`/p/${Lead.Id}`} className={Cx("block rounded-lg px-5 py-4", Lead.Priority === "urgent" ? "bg-danger-soft" : "bg-brand-soft")}>
								<span className="flex flex-wrap items-center gap-x-2 text-sm text-ink/75">
									{Lead.Priority === "urgent" && <span className="inline-flex items-center gap-1 font-semibold text-danger"><TriangleAlert className="size-3.5" aria-hidden />{T("Urgent")}</span>}
									{Lead.Priority === "important" && <span className="font-semibold text-brand-ink">{T("Important")}</span>}
									<span>{Lead.Community}</span><span aria-hidden>·</span><span>{FormatDate(Lead.At, T.Language, { weekday: "long" })}</span>
									{States[Lead.State] && <span className="ml-auto font-medium">{States[Lead.State]}</span>}
								</span>
								<span lang={LangOf(Lead.Title, T.Language)} className="mt-1 block text-lg leading-snug font-semibold">{Lead.Title}</span>
								{Lead.Excerpt && <span className="mt-1 block text-ink/85">{Lead.Excerpt}</span>}
							</Link>
							{Others.length > 0 && (
								<ul className="mt-2 divide-y divide-line">
									{Others.map((Item) => (
										<li key={Item.Id}>
											<Link href={`/p/${Item.Id}`} className={Row}>
												<span className="min-w-0 flex-1">
													<span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span>
													<span className="block text-sm text-muted">{[Item.Priority === "urgent" && T("Urgent"), Item.Priority === "important" && T("Important"), Item.Community, FormatDate(Item.At, T.Language, { weekday: "long" })].filter(Boolean).join(" · ")}</span>
												</span>
												{States[Item.State] && <span className={Cx("shrink-0 self-center text-sm", Item.State === "unconfirmed" ? "font-medium text-clay" : "text-muted")}>{States[Item.State]}</span>}
												<ChevronRight className="size-4 shrink-0 self-center text-muted" aria-hidden />
											</Link>
										</li>
									))}
								</ul>
							)}
						</Section>
					)}
					{Digest.Events.length > 0 && (
						<Section Title={IsDaily ? T("Coming up") : T("Coming up this week")} Href="/events" Label={T("All events")}>
							<ul className="divide-y divide-line">
								{Digest.Events.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/events/${Item.Id}`} className={Row}>
											<span className="flex w-12 shrink-0 flex-col items-center self-start rounded-md bg-sunken py-1.5 leading-none">
												<span className="text-xs text-muted">{FormatDate(Item.StartsAt, T.Language, { weekday: "short" })}</span>
												<span className="mt-1 text-xl font-semibold tabular-nums">{FormatDate(Item.StartsAt, "en", { day: "numeric" })}</span>
											</span>
											<span className="min-w-0 flex-1">
												<span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span>
												<span className="block text-sm text-muted">{[FormatDate(Item.StartsAt, T.Language, { timeStyle: "short" }), Item.Venue].filter(Boolean).join(" · ")}</span>
												{Item.Going > 0 && <span className="block text-sm text-muted">{T.Count(Item.Going, "{n} neighbor is going", "{n} neighbors are going")}</span>}
											</span>
											{(Item.Status === "going" || Item.Status === "maybe") && <Badge Tone={Item.Status === "going" ? "brand" : "neutral"} className="self-center">{Item.Status === "going" ? T("Going") : T("Maybe")}</Badge>}
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					{Digest.Answers.length > 0 && (
						<Section Title={T("Questions answered")}>
							<ul className="space-y-1">
								{Digest.Answers.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/p/${Item.Id}`} className="-mx-3 block rounded-md px-3 py-3 transition-colors hover:bg-hover">
											<span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span>
											<span className="mt-1.5 block border-l-2 border-brand/40 pl-3 text-ink/85">{Item.Answer}</span>
											<span className="mt-1.5 block text-sm text-muted">{[Item.AnswerBy, Item.Relation === "mine" ? T("You asked") : Item.Relation === "followed" ? T("You follow this") : null, T.Count(Item.Replies, "{n} new reply", "{n} new replies")].filter(Boolean).join(" · ")}</span>
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					{Digest.Help.length > 0 && (
						<Section Title={T("Neighbors who need help")} Href="/help" Label={T("All requests")}>
							<ul className="divide-y divide-line">
								{Digest.Help.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/help/${Item.Id}`} className={Row}>
											<span className="min-w-0 flex-1">
												<span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span>
												<span className="block text-sm text-muted">{[Item.Timing, Item.Area || Item.Community].filter(Boolean).join(" · ")}</span>
											</span>
											<span className={Cx("shrink-0 self-center text-sm", Item.Responses === 0 ? "font-medium text-clay" : "text-muted")}>{Item.Responses === 0 ? T("No replies yet") : T.Count(Item.Responses, "{n} reply", "{n} replies")}</span>
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					{Digest.Listings.length > 0 && (
						<Section Title={T("Picked for you")} Href="/market" Label={T("All listings")}>
							<ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
								{Digest.Listings.map((Item) => (
									<li key={Item.Id}>
										<Link href={`/market/${Item.Id}`} className="group block">
											{Item.MediaId ? <Picture MediaId={Item.MediaId} Alt="" Width={480} className="aspect-[4/3] w-full rounded-md bg-sunken object-cover" /> : <span lang={LangOf(Item.Area, T.Language)} className="flex aspect-[4/3] w-full items-center rounded-md bg-sunken px-4 text-sm text-muted">{Item.Area || T("No photo")}</span>}
											<span lang={LangOf(Item.Title, T.Language)} className="mt-2 block truncate font-medium group-hover:underline">{Item.Title}</span>
											<span className="block text-sm text-muted">{ListingPrice(Item, T)}</span>
										</Link>
									</li>
								))}
							</ul>
						</Section>
					)}
					{Digest.Changes.length > 0 && (
						<Section Title={T("What changed")}>
							<ul className="divide-y divide-line">
								{Digest.Changes.map((Item) => {
									const Icon = ChangeIcons[Item.Kind];
									return (
										<li key={Item.Href}>
											<Link href={Item.Href} className={Row}>
												<Icon className="mt-0.5 size-[18px] shrink-0 text-brand" aria-hidden />
												<span className="min-w-0 flex-1"><span lang={LangOf(Item.Title, T.Language)} className="block font-medium">{Item.Title}</span><span className="block text-sm text-muted">{T(Item.Template, Item.Params)}</span></span>
											</Link>
										</li>
									);
								})}
							</ul>
						</Section>
					)}
					<p className="mt-12 flex items-center gap-2 border-t border-line pt-5 font-medium"><CircleCheck className="size-[18px] text-brand" aria-hidden />{T("That is everything. You are up to date.")}</p>
				</>
			)}
			<p className="mt-3 text-sm text-muted">
				{Props.Frequency === "weekly" ? T("You get this by email on Friday mornings.") : Props.Frequency === "daily" ? T("You get this by email every morning.") : T("You do not get this by email.")}{" "}
				<Link href="/settings/notifications" className="font-medium text-brand-ink hover:underline">{T("Change")}</Link>
			</p>
		</article>
	);
}
