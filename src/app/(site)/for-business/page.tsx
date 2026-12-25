import type { Metadata } from "next";

import { Plate } from "@/features/site/facade";
import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, Press, Shot, Wide } from "@/features/site/parts";
import { BusinessPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { IsBillingOpen } from "@/server/services/billing";
import { FormatPrice } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("For local businesses"), T("A free page where people nearby find your hours, services, and honest reviews, and can write to you directly."), "/for-business");
}

export default async function BusinessPage() {
	const T = await GetT();
	const Pro = BusinessPlans.business_pro;
	return (
		<>
			<Wide className="site-page">
				<div className="site-page-row"><h1>{T("Be found by the people who walk past every day.")}</h1><div><p className="site-lead">{T("A free page with your hours, services, and reviews. Neighbors look for a plumber or a birthday cake right here, and write to you directly.")}</p><div className="site-hero-act"><Press Href="/directory/new">{T("Add your business")}</Press></div></div></div>
			</Wide>
			<Wide>
				<div className="site-awning" aria-hidden />
				<div className="site-shopfront">
					<div className="site-window aspect-[2000/1180] max-sm:aspect-[780/818]"><div className="site-pane"><Shot Name="business" IsEager Alt={T("A business page with hours, services, and reviews")} /></div></div>
					<div className="site-card" aria-hidden><Plate>6:00</Plate><p className="site-serif text-[clamp(1.75rem,2.4vw,2.75rem)]">{T("Open from six. The first rolls go by seven.")}</p><svg viewBox="0 0 200 90"><g fill="#9d4a2b"><path d="M8 72c0-22 14-34 34-34s34 12 34 34ZM84 78c4-26 60-58 104-52-4 30-60 58-104 52Z" /></g><g stroke="#f4bc52" strokeWidth="4" strokeLinecap="round" fill="none"><path d="M28 46l8 16M46 44l8 16M106 62l10 10M124 50l10 12M144 40l10 12M164 32l8 10" /></g></svg></div>
				</div>
				<p className="pt-3 text-sm text-muted">{T("An example. Pekáreň U zrnka is made up, and so are its reviews.")}</p>
			</Wide>
			<Wide className="site-section">
				<Ledger Rows={[
					{ Term: T("Your page, free"), Text: T("Contacts, opening hours, photos, and services. If neighbors already added you, claim the page and we check that it is yours. Everyone can open it, also without an account, and search engines can find it.") },
					{ Term: T("Inquiries instead of missed calls"), Text: T("People write to you in the app. You answer when your hands are free.") },
					{ Term: T("Reviews you can answer"), Text: T("One review per person, from people with an account. You can reply publicly and report one that breaks the rules. Nobody can pay to remove a review, not even you.") },
					{ Term: T("Business Pro"), Text: <>{T("More photos and services, news for people nearby, visit numbers, and a labeled featured place.")}{!IsBillingOpen() && <> {T("Planned price. Paid plans are not on sale yet.")}</>}</>, Aside: <span>{T("{price} a month", { price: FormatPrice(Pro.MonthCents, T.Language) })}</span> },
					{ Term: T("Local promotion"), Text: T("Show an offer in one neighborhood for a set time. It is always marked as sponsored, shown rarely, and people can hide it. We do not target by age, health, or anything personal. There is no price list yet: you send the message for free, we write to you with a price, and it runs only after you agree and pay.") },
				]} />
				<Onward Href="/pricing#business" className="mt-7">{T("Compare plans")}</Onward>
			</Wide>
		</>
	);
}
