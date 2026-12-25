import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, PageIntro, Wide } from "@/features/site/parts";
import { Pricing } from "@/features/site/pricing";
import { CommunityPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { IsBillingOpen } from "@/server/services/billing";
import { Notice } from "@/ui/display";
import { FormatPrice } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Pricing"), T("Neighborly is free for residents. Communities and businesses pay only when they need more."), "/pricing");
}

export default async function PricingPage() {
	const T = await GetT();
	const Monthly = (Plan: "pro" | "organization") => FormatPrice(CommunityPlans[Plan].MonthCents!, T.Language);
	return (
		<>
			<PageIntro Title={T("Free for residents. Paid only by those who run things.")} Text={T("A resident never pays. A community can stay on the free plan for good. Paid plans add tools for administrators, and they never lock away what residents already wrote.")} />
			<Wide className="pb-20">
				{!IsBillingOpen() && <Notice Tone="amber" className="mb-8" Title={T("Paid plans are not on sale yet")}>{T("The prices below are what we plan to charge. The free plan works now.")}</Notice>}
				<section className="mb-16">
					<h2 className="mb-6 text-2xl tracking-tight sm:text-3xl">{T("Which one fits you")}</h2>
					<Ledger Rows={[
						{ Term: T("You live here"), Text: T("Nothing to buy. Everything residents use is free, in every community."), Aside: <span className="font-medium">{FormatPrice(0, T.Language)}</span> },
						{ Term: T("Your building or street runs itself"), Text: T("Start free: official announcements with read counts, reports, events, and polls are all there. Community Pro makes sense when you want to book the laundry or a shared room, schedule notices, invite from a list, or export records for a meeting. Plus has the same tools for more administrators, with priority support."), Aside: <span className="font-medium">{T("free, or {price} a month", { price: Monthly("pro") })}</span> },
						{ Term: T("You manage several buildings"), Text: T("One Organization plan covers every community you link, however many. One announcement goes to all of them, and the buildings need no plan of their own."), Aside: <span className="font-medium">{T("{price} a month for all of them", { price: Monthly("organization") })}</span> },
						{ Term: T("You speak for a town"), Text: T("We agree on the scope first and then on the price."), Aside: <Onward Href="/support?topic=organization">{T("Write to us")}</Onward> },
					]} />
				</section>
				<Pricing StartHref="/communities/new" />
				<p className="mt-8 text-sm text-muted">{T("Prices are in euros and include VAT where it applies. The exact amount and tax are shown before you pay. Payments are handled by Stripe.")}</p>
				<h2 className="mt-20 mb-6 text-2xl tracking-tight sm:text-3xl">{T("Before you ask")}</h2>
				<Ledger Rows={[
					{ Term: T("Can we cancel?"), Text: T("Yes, under Billing, in two clicks. The plan runs to the end of the period you paid for and does not renew.") },
					{ Term: T("What happens then?"), Text: T("The community goes back to the free plan. Nothing is deleted. Extra administrators keep their place, but you cannot add more until you are under the limit.") },
					{ Term: T("What if a payment fails?"), Text: T("We tell you and try again. The tools keep working for 14 days, so one expired card does not stop anything.") },
					{ Term: T("Do ads disappear with a paid plan?"), Text: T("No. Local ads are rare, always labeled, and anyone can hide them, on every plan.") },
				]} />
			</Wide>
		</>
	);
}
