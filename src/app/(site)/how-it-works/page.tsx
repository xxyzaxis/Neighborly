import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Onward, PageIntro, Shot, Wide } from "@/features/site/parts";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("How it works"), T("Join with a code or find your neighborhood, see what matters today, and get back to your life."), "/how-it-works");
}

export default async function HowItWorksPage() {
	const T = await GetT();
	const Parts = [
		{ Name: "join", Title: T("Get in"), Text: [T("Use the code from the poster in your entrance, a link from a neighbor, or search for your town."), T("Open communities let you in right away. Private ones ask an administrator first. A code from the building can mark you as a verified resident.")] },
		{ Name: "phone", Title: T("See what matters today"), Text: [T("Home puts official notices first, then what is new: questions, events, help, things for sale."), T("For you sorts by a few plain signals, such as your interests and recent replies. Latest is simply by time. You choose.")] },
		{ Name: "market", Title: T("Ask, lend, give, sell"), Text: [T("A request for help goes to people a few minutes away. A thing you no longer need finds a new owner downstairs."), T("You agree on the details in messages. We do not handle money between neighbors and take no fee.")] },
		{ Name: "event", Title: T("Meet"), Text: [T("Create an event, see who is coming, and everyone gets a reminder. Add it to your own calendar with one tap."), T("Members see it by default. You can also make an event public and share the link.")] },
	];
	return (
		<>
			<PageIntro Title={T("Open it in the morning, know what is going on, close it.")} Text={T("Neighborly is a place for one building, street, or district. Here is what happens from the first minute.")}><LinkButton href="/register" Kind="primary" Size="lg">{T("Join your community")}</LinkButton></PageIntro>
			<Wide>
				<ol className="border-t border-line">
					{Parts.map((Part, Position) => (
						<li key={Part.Name} className="grid gap-x-12 gap-y-6 border-b border-line py-12 lg:grid-cols-12 lg:py-16">
							<div className="lg:col-span-5"><h2 className="text-2xl tracking-tight sm:text-3xl"><span className="mr-3 text-muted tabular-nums">{Position + 1}</span>{Part.Title}</h2>{Part.Text.map((Line) => <p key={Line} className="mt-3 max-w-prose text-base text-muted">{Line}</p>)}</div>
							<div className={Part.Name === "phone" ? "mx-auto w-64 overflow-hidden rounded-lg border border-line bg-canvas lg:col-span-7" : "overflow-hidden rounded-lg border border-line bg-canvas lg:col-span-7"}><Shot Name={Part.Name} Width={760} Height={360} Alt={Part.Title} className={Part.Name === "phone" ? "aspect-[390/600] w-full object-cover object-top" : "aspect-[4/3] w-full object-cover object-top-left sm:aspect-[792/354]"} /></div>
						</li>
					))}
				</ol>
				<section className="grid gap-x-12 gap-y-4 py-16 sm:py-24 lg:grid-cols-12">
					<h2 className="text-3xl tracking-[-0.025em] lg:col-span-5">{T("Nobody has started one where you live?")}</h2>
					<div className="max-w-prose text-base text-muted lg:col-span-7">
						<p>{T("Start it yourself. Choose a name, say who it is for, and set the rules. We prepare a welcome message, a first announcement, and a poster with a code for the entrance.")}</p>
						<p className="mt-3">{T("It works on phones, tablets, and computers in the browser, and you can add it to your home screen.")}</p>
						<div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2"><LinkButton href="/communities/new" Kind="primary">{T("Start a community")}</LinkButton><Onward Href="/faq">{T("Questions and answers")}</Onward></div>
					</div>
				</section>
			</Wide>
		</>
	);
}
