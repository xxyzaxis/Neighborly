import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Ledger, PageIntro, Wide } from "@/features/site/parts";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("About Neighborly"), T("Why Neighborly exists, how it earns money, and what we will not do."), "/about");
}

export default async function AboutPage() {
	const T = await GetT();
	return (
		<>
			<PageIntro Title={T("We want you to know the name of the person upstairs.")} Text={T("People live closer together than ever and know less about each other. Notices hang in the entrance, chats overflow, and the ladder everyone needs is always somewhere else.")} />
			<Wide className="pb-20">
				<div className="mb-14 grid gap-x-12 lg:grid-cols-12"><div className="max-w-prose space-y-4 text-lg lg:col-span-7 lg:col-start-5">
					<p>{T("Neighborly is one calm place for a building, a street, or a district. It is made so that you find what you need and then go and meet the person, not so that you keep scrolling.")}</p>
					<p>{T("We start in Slovakia, in Slovak and English. We would rather have a few neighborhoods where it really works than many empty ones.")}</p>
				</div></div>
				<Ledger Rows={[
					{ Term: T("How we earn money"), Text: T("Communities and businesses can pay for extra tools, and local businesses can pay for a labeled offer. Residents do not pay, with money or with their data.") },
					{ Term: T("What we measure"), Text: T("Questions answered, help given, things passed on, people who came. Not minutes spent in the app.") },
					{ Term: T("What we will not do"), Text: T("Sell personal data. Hide what is an ad. Hold a community's content behind a payment. Remove a bad review for money.") },
					{ Term: T("Who runs it"), Text: <Blanks Text={T("[Company name], [registered address], [company ID]. These details will be filled in before launch.")} /> },
				]} />
				<div className="mt-10 flex flex-wrap gap-2"><LinkButton href="/register" Kind="primary">{T("Join your community")}</LinkButton><LinkButton href="/support">{T("Write to us")}</LinkButton></div>
			</Wide>
		</>
	);
}

function Blanks(Props: { Text: string }) {
	return <>{Props.Text.split(/(\[[^\]]+\])/).map((Part, Position) => (Part.startsWith("[") ? <mark key={Position} className="rounded-sm bg-amber-soft px-1 text-amber">{Part}</mark> : Part))}</>;
}
