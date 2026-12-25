import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, PageIntro, Shot, Wide } from "@/features/site/parts";
import { CommunityPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { FormatPrice } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("For organizations and municipalities"), T("Reach residents with one official announcement, handle reports with a clear status, and run several communities in one place."), "/for-organizations");
}

export default async function OrganizationsPage() {
	const T = await GetT();
	return (
		<>
			<PageIntro Title={T("Say it once. See how many read it.")} Text={T("For property managers, owners' associations, and towns. One official announcement reaches every resident who has joined, and you see how many read it.")}>
				<LinkButton href="/organizations/new" Kind="primary" Size="lg">{T("Set up an organization")}</LinkButton>
				<LinkButton href="/support?topic=organization" Size="lg">{T("Talk to us")}</LinkButton>
			</PageIntro>
			<section className="border-y border-line bg-sunken"><Wide className="pt-10"><div className="overflow-hidden rounded-t-lg border border-b-0 border-line"><Shot Name="manage" IsEager Alt={T("The overview page of a community administrator")} /></div></Wide></section>
			<Wide className="py-16 sm:py-24">
				<h2 className="mb-8 text-3xl tracking-[-0.025em]">{T("What you get")}</h2>
				<Ledger Rows={[
					{ Term: T("Official announcements"), Text: T("Clearly marked, with a priority and an end date, and scheduled ahead on a paid plan. Urgent ones go right away to every phone that allows notifications. You see how many people read them and how many confirmed.") },
					{ Term: T("Reports with a status"), Text: T("A resident reports a broken light. You review it, forward it, or close it, and everyone sees where it stands. The history stays.") },
					{ Term: T("Verified residents"), Text: T("Put a code in each mailbox and decide whether it marks people as verified. The poster in the entrance can let people in or ask you first. Nobody has to send a document.") },
					{ Term: T("Shared rooms and equipment"), Text: T("Bookings for the laundry, the workshop, or the hall. One slot, one name, no paper list.") },
					{ Term: T("Several communities together"), Text: T("Post to all your buildings or districts at once. Each keeps its own members, rules, and privacy.") },
					{ Term: T("Moderation on the record"), Text: T("Every removal has a reason, can be appealed, and is written to a log. That protects residents and you.") },
				]} />
			</Wide>
			<section data-theme="dark" className="border-y border-line bg-canvas text-ink">
				<Wide className="py-16 sm:py-20">
					<h2 className="text-3xl tracking-[-0.025em]">{T("What it does not do")}</h2>
					<ul className="mt-7 grid gap-x-12 gap-y-7 text-base sm:grid-cols-3">
						{[
							[T("It is not a legal vote"), T("Polls show what people think. They do not replace a vote of owners under the law on flats.")],
							[T("It does not replace required notices"), T("Where the law asks for paper or another delivery method, you still need it.")],
							[T("It does not hand you contacts"), T("You see names, roles, and the flat number if one is noted. Never emails or phone numbers.")],
						].map(([Term, Text]) => <li key={Term}><h3 className="text-lg">{Term}</h3><p className="mt-1.5 text-muted">{Text}</p></li>)}
					</ul>
				</Wide>
			</section>
			<Wide className="grid items-baseline gap-x-12 gap-y-6 py-16 sm:py-24 lg:grid-cols-12">
				<h2 className="text-3xl tracking-[-0.025em] lg:col-span-5">{T("What it costs")}</h2>
				<div className="max-w-prose space-y-3 text-base text-muted lg:col-span-7">
					<p>{T("One building can start free. The Organization plan for several communities is {price} a month. For towns we agree on the scope first and then on the price.", { price: FormatPrice(CommunityPlans.organization.MonthCents!, T.Language) })}</p>
					<Onward Href="/pricing">{T("Compare plans")}</Onward>
				</div>
			</Wide>
		</>
	);
}
