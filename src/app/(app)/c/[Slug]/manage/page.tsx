import { ArrowRight, Check, Circle, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { HealthPanel } from "@/features/community/health";
import { LoadManaged } from "@/features/community/load";
import { RequestList } from "@/features/community/request-list";
import { GetT } from "@/server/i18n";
import { GetOverview } from "@/server/services/community-analytics";
import { LinkButton } from "@/ui/button";
import { PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Administration")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function OverviewPage(Props: PageProps) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const Data = await GetOverview(Viewer, Community.Id);
	const Root = `/c/${Slug}/manage`;
	const Change = (Value: number) => (Value === 0 ? T("Same as the month before") : Value > 0 ? T("{n} more than the month before", { n: Value }) : T("{n} fewer than the month before", { n: -Value }));
	const Numbers = [
		{ Label: T("Members"), Value: Data.Members.Now, Hint: T.Count(Data.Members.Joined, "{n} new in 30 days", "{n} new in 30 days") },
		{ Label: T("Took part in 30 days"), Value: Data.Active.Now, Hint: Change(Data.Active.Change) },
		{ Label: T("Posts in 30 days"), Value: Data.Posts.Now, Hint: Change(Data.Posts.Change) },
		{ Label: T("Events ahead"), Value: Data.Events.Upcoming, Hint: Data.Events.Next ? T("Next: {title}, {date}", { title: Data.Events.Next.Title, date: FormatDate(Data.Events.Next.StartsAt, T.Language, { day: "numeric", month: "short" }) }) : T("None planned in 30 days") },
	];
	const Pending = [
		{ Count: Data.Pending.Reports, Label: T.Count(Data.Pending.Reports, "{n} open report", "{n} open reports"), Href: `${Root}/moderation` },
		{ Count: Data.Pending.Appeals, Label: T.Count(Data.Pending.Appeals, "{n} appeal to decide", "{n} appeals to decide"), Href: `${Root}/moderation?view=appeals` },
		{ Count: Data.Pending.AppealsElsewhere, Label: Data.Pending.HasOtherAdmins ? T("Neighborly decides an appeal, because every administrator here made the decision or reported it.") : T("Neighborly decides an appeal, because nobody else here can. Appoint a second administrator."), Href: Data.Pending.HasOtherAdmins ? `${Root}/moderation?view=appeals` : `${Root}/members` },
		{ Count: Data.Pending.Issues, Label: T.Count(Data.Pending.Issues, "{n} new issue report", "{n} new issue reports"), Href: `/issues?community=${Community.Id}` },
		{ Count: Data.Pending.Late, Label: T.Count(Data.Pending.Late, "{n} issue past its date", "{n} issues past their date"), Href: `/issues?community=${Community.Id}&show=overdue` },
	].filter((Item) => Item.Count > 0);
	const Steps = { description: { Label: T("Describe the community"), Href: `${Root}/settings` }, rules: { Label: T("Write down the rules"), Href: `${Root}/settings#rules` }, welcome: { Label: T("Reply to a new member"), Href: `/c/${Slug}` }, invite: { Label: T("Bring the first neighbor with a poster or a link"), Href: `${Root}/invitations` }, neighbors: { Label: T("Reach ten members"), Href: `${Root}/invitations` }, helper: { Label: T("Find a second person to help you"), Href: `${Root}/members` }, announcement: { Label: T("Publish the first announcement"), Href: `/create?kind=announcement&community=${Community.Id}` }, event: { Label: T("Plan the first event"), Href: `/events/new?community=${Community.Id}` } };
	const NextStep = Data.Members.Now < 10 ? Data.Checklist.find((Item) => !Item.IsDone) : undefined;
	const Done = Data.Checklist.filter((Item) => Item.IsDone).length;
	return (
		<>
			<PageHeader Title={T("Overview")} Actions={<LinkButton href={`/create?kind=announcement&community=${Community.Id}`} Icon={<Megaphone />}>{T("New announcement")}</LinkButton>} />
			<dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 xl:grid-cols-4">
				{Numbers.map((Item) => <div key={Item.Label} className="min-w-0"><dt className="text-sm text-muted">{Item.Label}</dt><dd><span className="block text-2xl font-semibold">{Item.Value.toLocaleString(T.Language)}</span><span className="block text-sm text-muted">{Item.Hint}</span></dd></div>)}
			</dl>
			<div className="mt-7 grid gap-x-12 gap-y-9 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
				<section aria-labelledby="waiting">
					<h2 id="waiting" className="text-base">{T("Waiting for you")}</h2>
					{Pending.length === 0 && Data.Requests.length === 0 && <p className="mt-1 flex items-center gap-2 text-muted"><Check className="size-4 text-brand" aria-hidden />{NextStep ? T("Nothing is waiting.") : T("Nothing is waiting. Well done.")}</p>}
					{Pending.length === 0 && Data.Requests.length === 0 && NextStep && <p className="mt-2">{T("Next step")}: <Link href={Steps[NextStep.Key].Href} className="font-medium text-brand-ink underline underline-offset-2">{Steps[NextStep.Key].Label}</Link></p>}
					{Pending.length > 0 && <ul className="mt-2 divide-y divide-line border-y border-line">{Pending.map((Item) => <li key={Item.Href}><Link href={Item.Href} className="flex min-h-11 items-center justify-between gap-3 font-medium hover:text-brand-ink">{Item.Label}<ArrowRight className="size-4 text-muted" aria-hidden /></Link></li>)}</ul>}
					{Data.Requests.length > 0 && (
						<div className="mt-4">
							<h3 className="text-sm text-muted">{T.Count(Data.Pending.Requests, "{n} person wants to join", "{n} people want to join")}</h3>
							<RequestList CommunityId={Community.Id} Requests={Data.Requests} />
							{Data.Pending.Requests > Data.Requests.length && <Link href={`${Root}/members?view=requests`} className="inline-flex min-h-10 items-center text-sm font-medium text-brand-ink hover:underline">{T("See all requests")}</Link>}
						</div>
					)}
				</section>
				<div className="space-y-9">
					{Data.Checklist.length > 0 && Done < Data.Checklist.length && (
						<section aria-labelledby="checklist">
							<div className="flex items-baseline justify-between gap-4"><h2 id="checklist" className="text-base">{T("Getting started")}</h2><p className="text-sm text-muted">{T("{done} of {total} done", { done: Done, total: Data.Checklist.length })}</p></div>
							<ul className="mt-2">
								{[...Data.Checklist].sort((First, Second) => Number(First.IsDone) - Number(Second.IsDone)).map((Item) => (
									<li key={Item.Key}>
										{Item.IsDone ? <p className="flex min-h-9 items-center gap-2.5 text-muted"><Check className="size-4 text-brand" role="img" aria-label={T("Done")} />{Steps[Item.Key].Label}</p> : <Link href={Steps[Item.Key].Href} className="flex min-h-9 items-center gap-2.5 font-medium hover:underline pointer-coarse:min-h-11"><Circle className="size-4 text-line-strong" aria-hidden />{Steps[Item.Key].Label}</Link>}
									</li>
								))}
							</ul>
							{Data.Checklist.some((Item) => Item.Key === "helper" && !Item.IsDone) && <p className="mt-2 text-sm text-muted">{T("While you are the only administrator, Neighborly decides appeals against your decisions. A second administrator can decide them here.")}</p>}
						</section>
					)}
					{Data.Health && <HealthPanel Health={Data.Health} T={T} />}
				</div>
			</div>
		</>
	);
}
