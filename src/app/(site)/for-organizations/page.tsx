import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, Press, Shot, Wide } from "@/features/site/parts";
import { CommunityPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { IsBillingOpen } from "@/server/services/billing";
import { FormatPrice } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("For organizations and municipalities"), T("Reach residents with one official announcement, handle reports with a clear status, and run several communities in one place."), "/for-organizations");
}

export default async function OrganizationsPage() {
	const T = await GetT();
	const Specs = [
					{ Term: T("Official announcements"), Text: T("Clearly marked, with a priority and an end date, and scheduled ahead on a paid plan. Urgent ones go right away to every phone that allows notifications. You see how many people read them and how many confirmed.") },
					{ Term: T("Reports with a status"), Text: T("A resident reports a broken light. You review it, forward it, or close it, and everyone sees where it stands. The history stays.") },
					{ Term: T("Verified residents"), Text: T("Put a code in each mailbox and decide whether it marks people as verified. The poster code can add people right away or ask you first. Nobody has to send a document.") },
					{ Term: T("Shared rooms and equipment"), Text: T("Bookings for the laundry, the workshop, or the hall. One slot, one name, no paper list.") },
					{ Term: T("Several communities together"), Text: T("Post to all your buildings or districts at once. Each keeps its own members, rules, and privacy.") },
					{ Term: T("Moderation on the record"), Text: T("Every removal has a reason, can be appealed, and is written to a log. That protects residents and you.") },
	];
	const [Lead, ...Rest] = Specs;
	return (
		<>
			<section className="site-org-head" data-night>
				<Wide className="site-page pb-0!">
					<div className="site-page-row"><h1>{T("Say it once. See how many read it.")}</h1><div><p className="site-lead">{T("For property managers, owners' associations, and towns. One official announcement reaches every resident who has joined, and you see how many read it.")}</p><div className="site-hero-act"><Press Href="/organizations/new" className="site-press-lamp">{T("Set up an organization")}</Press><Onward Href="/support?topic=organization">{T("Talk to us")}</Onward></div></div></div>
				</Wide>
				<Estate />
			</section>
			<Wide className="site-section">
				<div className="grid items-center gap-x-14 gap-y-8 min-[900px]:grid-cols-12">
					<div className="min-[900px]:col-span-4"><h2 className="text-[clamp(1.875rem,1.4rem+1.7vw,3rem)]!">{Lead!.Term}</h2><p className="mt-5 text-muted">{Lead!.Text}</p></div>
					<div className="site-wall is-stone min-[900px]:col-span-8"><div className="site-window"><Shot Name="reads" Alt={T("A list of announcements with how many people read and confirmed each one")} /></div></div>
				</div>
				<h2 className="mt-[var(--gap-section)] mb-8">{T("What else you get")}</h2>
				<Ledger Rows={Rest} />
			</Wide>
			<Wide><div className="site-wall"><div className="site-window"><Shot Name="manage" Alt={T("The overview page of a community administrator")} /></div></div></Wide>
			<Wide className="site-section grid gap-x-16 gap-y-8 lg:grid-cols-12">
				<h2 className="lg:col-span-4">{T("What it does not do")}</h2>
				<ul className="site-form lg:col-span-8">
					{[
							[T("It is not a legal vote"), T("Polls show what people think. They do not replace a vote of owners under the law on flats.")],
							[T("It does not replace required notices"), T("Where the law asks for paper or another delivery method, you still need it.")],
							[T("It does not hand you contacts"), T("You see names, roles, and the flat number if one is noted. Never emails or phone numbers.")],
					].map(([Term, Text]) => <li key={Term} className="first:border-t-0 first:pt-0"><i aria-hidden /><div><h3 className="text-[1.375rem]!">{Term}</h3><p className="mt-1.5 text-muted">{Text}</p></div></li>)}
				</ul>
			</Wide>
			<section className="site-versus site-section"><Wide>
				<h2 className="sr-only">{T("What it costs")}</h2>
				<div className="site-pair-price">
					<div><p className="site-sum mt-0! max-w-none!">{FormatPrice(0, T.Language)}</p><p>{T("One building can start free.")}</p></div>
					<div><p className="site-sum mt-0! max-w-none!">{FormatPrice(CommunityPlans.organization.MonthCents!, T.Language)}</p><p>{T("a month for all your communities together. For towns we agree on the scope first and then on the price.")}</p>{!IsBillingOpen() && <p className="text-sm text-muted">{T("Planned price. Paid plans are not on sale yet.")}</p>}</div>
				</div>
				<Onward Href="/pricing" className="mt-6">{T("Compare plans")}</Onward>
			</Wide></section>
		</>
	);
}

function Estate() {
	const Houses = [[0, 190, 5, 7], [200, 120, 4, 4], [330, 230, 6, 8], [560, 150, 3, 5], [680, 205, 5, 7], [900, 120, 5, 4], [1070, 240, 4, 9], [1240, 160, 5, 5]] as const;
	return (
		<svg className="is-row" viewBox="0 0 1440 260" preserveAspectRatio="xMidYMax slice" aria-hidden>
			{Houses.map(([Left, Height, Columns, Rows], House) => (
				<g key={Left} transform={`translate(${Left + 10} ${260 - Height})`}>
					<rect width={Columns * 34 + 14} height={Height} fill={House % 2 ? "#1d463a" : "#245445"} />
					{Array.from({ length: Columns * Rows }, (_Unused, Position) => <rect key={Position} x={12 + (Position % Columns) * 34} y={14 + Math.floor(Position / Columns) * 26} width="19" height="14" fill={Position === Columns ? "#f4bc52" : House % 2 ? "#2c5b4b" : "#346a58"} />)}
				</g>
			))}
		</svg>
	);
}
