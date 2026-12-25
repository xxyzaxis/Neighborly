import { Check, Circle, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ApplyForm, LeaveButton } from "@/features/platform/ambassador-forms";
import { GetT } from "@/server/i18n";
import { GetMyAmbassadorship, ListAmbassadors } from "@/server/services/ambassadors";
import { RequirePageViewer } from "@/server/session";
import { Avatar, Notice, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Ambassadors") };
}

export default async function AmbassadorsPage() {
	const Viewer = await RequirePageViewer();
	const [T, Mine, Everyone] = await Promise.all([GetT(), GetMyAmbassadorship(Viewer), ListAmbassadors(Viewer)]);
	const { Application, Attribution } = Mine;
	const Texts = {
		first_neighbor: T("The first neighbor joined through you"),
		first_voice: T("Someone you invited took part"),
		stairwell: T("Ten neighbors joined through you"),
		lively: T("Ten people you invited took part"),
		bridge: T("Neighbors in two communities"),
		neighborhood: T("Fifty neighbors joined through you"),
	};
	const CanApply = !Application || (Application.Status === "rejected" && Application.DecidedAt !== null && Application.DecidedAt.getTime() < Date.now() - 30 * 86_400_000);
	const HasProgress = Application?.Status === "approved" || Attribution.Invited > 0;
	return (
		<div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
			<div className="min-w-0">
				<PageHeader Title={T("Ambassadors")} Description={T("Ambassadors help their neighborhood get going: they invite the first neighbors, welcome new people, and start the first event. It is voluntary, and there is no scoreboard.")} />
				{Application?.Status === "pending" && <Notice Icon={<Clock aria-hidden />} Title={T("Your application is being read")} className="mb-8">{T("You applied for {area} on {date}. A person at Neighborly reads every application.", { area: Application.Area, date: FormatDate(Application.CreatedAt, T.Language) })}</Notice>}
				{Application?.Status === "rejected" && !CanApply && <Notice className="mb-8" Title={T("Not this time")}>{T("You can apply again 30 days after the last decision.")}</Notice>}
				{Application?.Status === "approved" && <Notice Tone="brand" Icon={<Check aria-hidden />} Title={T("You are an ambassador for {area}", { area: Application.Area })} className="mb-8">{T("Thank you. Share your invitation link or a poster from any community you belong to. People who join through it count here.")}</Notice>}
				{HasProgress && (
					<section aria-labelledby="milestones" className="mb-10">
						<h2 id="milestones" className="text-lg">{T("Your milestones")}</h2>
						<p className="mb-2 text-sm text-muted">{T("Only you see this. {joined}, {active}.", { joined: T.Count(Attribution.Invited, "{n} person joined through you", "{n} people joined through you"), active: T.Count(Attribution.TookPart, "{n} took part", "{n} took part") })}</p>
						<ul className="divide-y divide-line border-y border-line">
							{Mine.Milestones.map((Item) => {
								const IsDone = Item.Reached >= Item.Goal;
								return (
									<li key={Item.Key} className="flex items-center gap-3 py-3">
										{IsDone ? <span className="flex size-6 items-center justify-center rounded-full bg-brand text-on-brand"><Check className="size-3.5" role="img" aria-label={T("Reached")} /></span> : <Circle className="size-6 text-line-strong/60" strokeWidth={1.25} role="img" aria-label={T("Not yet")} />}
										<span className={IsDone ? "flex-1 font-medium" : "flex-1 text-muted"}>{Texts[Item.Key]}</span>
										{!IsDone && Item.Goal > 1 && <span className="text-sm text-muted tabular-nums">{T("{n} of {goal}", { n: Item.Reached, goal: Item.Goal })}</span>}
									</li>
								);
							})}
						</ul>
					</section>
				)}
				{CanApply && <section aria-labelledby="apply"><h2 id="apply" className="mb-4 text-lg">{T("Apply")}</h2><ApplyForm /></section>}
				{(Application?.Status === "approved" || Application?.Status === "pending") && <LeaveButton IsPending={Application.Status === "pending"} />}
			</div>
			<section aria-labelledby="thanks">
				<h2 id="thanks" className="mb-2 text-lg">{T("With thanks to")}</h2>
				{Everyone.length === 0 ? <p className="text-muted">{T("Nobody yet. You could be the first.")}</p> : (
					<ul className="divide-y divide-line border-y border-line">
						{Everyone.map((Person) => <li key={Person.Id}><Link href={`/u/${Person.Id}`} className="flex items-center gap-3 py-2.5 hover:underline"><Avatar Name={Person.Name} Image={Person.Image} Size="sm" /><span className="min-w-0"><span className="block truncate font-medium">{Person.Name}</span><span className="block truncate text-sm text-muted">{Person.Area}</span></span></Link></li>)}
					</ul>
				)}
				<p className="mt-3 text-sm text-muted">{T("Listed by area, never by numbers.")}</p>
			</section>
		</div>
	);
}
