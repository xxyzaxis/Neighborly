import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, Press, Shot, Wide } from "@/features/site/parts";
import { BusinessPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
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
					<div className="site-photo"><img src="/site/bakery.webp" alt={T("Fresh bread in a basket")} width={1200} height={800} loading="lazy" decoding="async" className="absolute inset-0" /></div>
				</div>
				<p className="pt-3 text-sm text-muted">{T("An example. Pekáreň U zrnka is made up, and so are its reviews.")}</p>
			</Wide>
			<Wide className="site-section">
				<Ledger Rows={[
					{ Term: T("Your page, free"), Text: T("Contacts, opening hours, photos, and services. If neighbors already added you, claim the page and we check that it is yours. Everyone can open it, also without an account, and search engines can find it.") },
					{ Term: T("Inquiries instead of missed calls"), Text: T("People write to you in the app. You answer when your hands are free.") },
					{ Term: T("Reviews you can answer"), Text: T("One review per person, from people with an account. You can reply publicly and report one that breaks the rules. Nobody can pay to remove a review, not even you.") },
					{ Term: T("Business Pro"), Text: T("More photos and services, news for people nearby, visit numbers, and a labeled featured place."), Aside: <span>{T("{price} a month", { price: FormatPrice(Pro.MonthCents, T.Language) })}</span> },
					{ Term: T("Local promotion"), Text: T("Show an offer in one neighborhood for a set time. It is always marked as sponsored, shown rarely, and people can hide it. We do not target by age, health, or anything personal. There is no price list yet: you send the message for free, we write to you with a price, and it runs only after you agree and pay.") },
				]} />
				<Onward Href="/pricing" className="mt-7">{T("Compare plans")}</Onward>
			</Wide>
		</>
	);
}
