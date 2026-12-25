import type { Metadata } from "next";

import { Ladder } from "@/features/site/facade";
import { PageMeta } from "@/features/site/metadata";
import { Ledger, Onward, Press, Wide } from "@/features/site/parts";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("About Neighborly"), T("Why Neighborly exists, how it earns money, and what we will not do."), "/about");
}

export default async function AboutPage() {
	const T = await GetT();
	return (
		<>
			<Wide className="site-page relative">
				<h1 className="max-w-[10em]">{T("We want you to know the name of the person upstairs.")}</h1>
				<div className="site-upstairs max-[1099px]:mt-10" aria-hidden><div className="site-window"><div className="site-pane site-lit"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax slice"><circle cx="50" cy="52" r="15" fill="#12332a" /><path d="M20 100c0-22 13-32 30-32s30 10 30 32Z" fill="#12332a" /></svg></div></div><div className="site-window"><div className="site-pane site-unlit" /></div><span className="is-bell">{T("Third floor: Mária")}</span><Ladder /></div>
				<div className="mt-[clamp(2.5rem,6vw,6rem)] grid gap-x-12 gap-y-8 lg:grid-cols-12">
					<p className="site-serif text-[clamp(1.5rem,1.1rem+1.6vw,2.5rem)] leading-[1.2]! lg:col-span-7">{T("People live closer together than ever and know less about each other. Notices hang in the entrance, chats overflow, and the ladder everyone needs is always somewhere else.")}</p>
					<div className="space-y-4 lg:col-span-4 lg:col-start-9">
						<p>{T("Neighborly is one calm place for a building, a street, or a district. It is made so that you find what you need and then go and meet the person, not so that you keep scrolling.")}</p>
						<p>{T("We start in Slovakia, in Slovak and English. We would rather have a few neighborhoods where it really works than many empty ones.")}</p>
					</div>
				</div>
				
			</Wide>
			<Wide className="pb-10">
				<Ledger Rows={[
					{ Term: T("How we earn money"), Text: T("Communities and businesses can pay for extra tools, and local businesses can pay for a labeled offer. Residents do not pay, with money or with their data.") },
					{ Term: T("What we measure"), Text: T("Questions answered, help given, things passed on, people who came. Not minutes spent in the app.") },
					{ Term: T("What we will not do"), Text: T("Sell personal data. Hide what is an ad. Hold a community's content behind a payment. Remove a bad review for money.") },
					{ Term: T("Who runs it"), Text: <Blanks Text={T("[Company name], [registered address], [company ID]. These details will be filled in before launch.")} /> },
				]} />
				<div className="site-hero-act mt-10!"><Press Href="/register">{T("Join your community")}</Press><Onward Href="/support">{T("Write to us")}</Onward></div>
			</Wide>
		</>
	);
}

function Blanks(Props: { Text: string }) {
	return <>{Props.Text.split(/(\[[^\]]+\])/).map((Part, Position) => (Part.startsWith("[") ? <mark key={Position} className="rounded-sm bg-amber-soft px-1 text-amber">{Part}</mark> : Part))}</>;
}
