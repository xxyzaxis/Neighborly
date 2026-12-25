import type { Metadata } from "next";

import { Onward, PageIntro } from "@/features/site/parts";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("The demo is full right now"), robots: { index: false } };
}

export default async function BusyPage() {
	const T = await GetT();
	return <PageIntro Title={T("The demo is full right now")} Text={T("Many people are trying Neighborly today, and there is no room for another copy. Room is made every hour, so please come back a little later.")}><Onward Href="/">{T("Back to the homepage")}</Onward></PageIntro>;
}
