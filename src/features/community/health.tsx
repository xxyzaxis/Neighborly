import type { Translate } from "@/i18n";
import type { Health } from "@/server/services/community-analytics";
import { Cx } from "@/ui/cx";

export function HealthPanel(Props: { Health: Health; T: Translate }) {
	const { T, Health: Data } = Props;
	const Names = { participation: T("Take part every week"), answers: T("Questions answered in two days"), reach: T("Announcements read"), rhythm: T("Regular activity"), care: T("Requests handled") };
	const Advice = {
		participation: T("Few members take part. A small poll or a question about something everybody knows is the easiest way in."),
		answers: T("Some questions wait too long. Answer one yourself today, or mention someone who knows."),
		reach: T("Many members miss announcements. Shorter titles with a date in them get read more often."),
		rhythm: T("Some weeks are silent. One regular post, such as a Friday round-up, keeps people coming back."),
		care: T("Something has been waiting for you for days. Go through the requests and reports first."),
	};
	const Levels = { thriving: T("Doing well"), steady: T("Steady"), quiet: T("Quiet"), struggling: T("Needs attention") };
	return (
		<section aria-labelledby="health">
			<div className="flex items-baseline justify-between gap-4">
				<h2 id="health" className="text-base">{T("Community health")}</h2>
				{Data.Score !== null && <p className="text-sm text-muted">{Levels[Data.Level!]} · <span className="font-semibold text-ink">{T("{n} of 100", { n: Data.Score })}</span></p>}
			</div>
			{Data.Score === null ? <p className="mt-1 text-sm text-muted">{T("There is not enough activity to say yet. Check back once a few neighbors have joined and written something.")}</p> : (
				<>
					<ul className="mt-3 space-y-2.5">
						{Data.Parts.map((Part) => (
							<li key={Part.Key} className="grid grid-cols-[9.5rem_minmax(0,1fr)_2.25rem] items-center gap-3 text-sm">
								<span>{Names[Part.Key]}</span>
								{Part.Score === null ? <span className="col-span-2 text-muted">{T("Too early to say")}</span> : (
									<>
										<span aria-hidden className="h-2 overflow-hidden rounded-sm bg-sunken"><span className={Cx("block h-full rounded-r-sm", Part.Key === Data.Weakest || Part.Score < 50 ? "bg-amber" : "bg-brand")} style={{ width: `${Part.Score}%` }} /></span>
										<span className="text-right tabular-nums">{Part.Score}</span>
									</>
								)}
							</li>
						))}
					</ul>
					{Data.Weakest && <p className="mt-3 text-sm"><span className="font-medium">{Names[Data.Weakest]}:</span> {Advice[Data.Weakest]}</p>}
					<p className="mt-2 text-sm text-muted">{T("Counted from the last 60 days. Full marks mean that three in ten members do something in a typical week and nine in ten questions get an answer.")}</p>
				</>
			)}
			<p className="mt-2 text-sm text-muted">{T("Only administrators see this.")}</p>
		</section>
	);
}
