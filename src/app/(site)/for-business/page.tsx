import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, PageIntro, Shot, Wide } from "@/features/site/parts";
import { BusinessPlans } from "@/lib/plans";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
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
			<PageIntro Title={T("Be found by the people who walk past every day.")} Text={T("A free page with your hours, services, and reviews. Neighbors look for a plumber or a birthday cake right here, and write to you directly.")}>
				<LinkButton href="/directory/new" Kind="primary" Size="lg">{T("Add your business")}</LinkButton>
			</PageIntro>
			<section className="border-y border-line bg-sunken"><Wide className="pt-10"><div className="overflow-hidden rounded-t-lg border border-b-0 border-line"><Shot Name="business" IsEager Alt={T("A business page with hours, services, and reviews")} /></div></Wide></section>
			<Wide className="py-16 sm:py-24">
				<Ledger Rows={[
					{ Term: T("Your page, free"), Text: T("Contacts, opening hours, photos, and services. If neighbors already added you, claim the page and we check that it is yours. Everyone can open it, also without an account, and search engines can find it.") },
					{ Term: T("Inquiries instead of missed calls"), Text: T("People write to you in the app. You answer when your hands are free.") },
					{ Term: T("Reviews you can answer"), Text: T("One review per person, from people with an account. You can reply publicly and report one that breaks the rules. Nobody can pay to remove a review, not even you.") },
					{ Term: T("Business Pro"), Text: T("More photos and services, news for people nearby, visit numbers, and a labeled featured place."), Aside: <span className="font-medium">{T("{price} a month", { price: FormatPrice(Pro.MonthCents, T.Language) })}</span> },
					{ Term: T("Local promotion"), Text: T("Show an offer in one neighborhood for a set time. It is always marked as sponsored, shown rarely, and people can hide it. We do not target by age, health, or anything personal. There is no price list yet: you send the message for free, we write to you with a price, and it runs only after you agree and pay.") },
				]} />
				<Onward Href="/pricing" className="mt-7">{T("Compare plans")}</Onward>
			</Wide>
		</>
	);
}
