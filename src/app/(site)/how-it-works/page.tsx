import type { Metadata } from "next";

import { PageMeta } from "@/features/site/metadata";
import { Onward, PageIntro, Press, Shot, Wide } from "@/features/site/parts";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("How it works"), T("Join with a code or find your neighborhood, see what matters today, and get back to your life."), "/how-it-works");
}

export default async function HowItWorksPage() {
	const T = await GetT();
	const Parts = [
		{ Name: "join", Alt: T("An invitation to a building with a button to create an account"), Title: T("Get in"), Text: [T("Use the code from the poster in your entrance, a link from a neighbor, or search for your town."), T("Open communities let you in right away. Private ones ask an administrator first. A code from the building can mark you as a verified resident.")] },
		{ Name: "phone", Alt: T("The home page on a phone with an urgent notice at the top"), Title: T("See what matters today"), Text: [T("Home puts official notices first, then what is new: questions, events, help, things for sale."), T("For you sorts by a few plain signals, such as your interests and recent replies. Latest is simply by time. You choose.")] },
		{ Name: "answers", Alt: T("Two neighbors answering a request for help"), Title: T("Ask, lend, give, sell"), Text: [T("A request for help goes to people a few minutes away. A thing you no longer need finds a new owner downstairs."), T("You agree on the details in messages. We do not handle money between neighbors and take no fee.")] },
		{ Name: "event", Alt: T("An event with the date, the place, and buttons to say if you are coming"), Title: T("Meet"), Text: [T("Create an event, see who is coming, and everyone gets a reminder. Add it to your own calendar with one tap."), T("Members see it by default. You can also make an event public and share the link.")] },
	];
	const Walls = ["", "is-lamp", "is-stone", "is-brick"];
	return (
		<>
			<PageIntro Title={T("Open it in the morning, know what is going on, close it.")} Text={T("Neighborly is a place for one building, street, or district. Here is what happens from the first minute.")}><Press Href="/join">{T("Join your community")}</Press></PageIntro>
			<Wide>
				<ol className="site-walk border-t-[5px] border-ink">
					{Parts.map((Part, Position) => (
						<li key={Part.Name}>
							<div className="is-text"><span className="site-number block" aria-hidden>{Position + 1}</span><h2>{Part.Title}</h2>{Part.Text.map((Line) => <p key={Line}>{Line}</p>)}</div>
							<div className={`is-view site-wall ${Walls[Position]}`}><div className={Part.Name === "phone" ? "site-window mx-auto max-w-[19rem]" : "site-window"}><Shot Name={Part.Name} Form={Part.Name === "join" ? "narrow" : undefined} Alt={Part.Alt} /></div></div>
						</li>
					))}
				</ol>
			</Wide>
			<section className="site-versus site-section mt-[var(--gap-section)]"><Wide className="grid gap-x-12 gap-y-6 lg:grid-cols-12">
				<h2 className="lg:col-span-6">{T("Nobody has started one where you live?")}</h2>
				<div className="lg:col-span-6 lg:pt-3">
					<p className="site-lead">{T("Start it yourself. Choose a name, say who it is for, and set the rules. We prepare a welcome message, a first announcement, and a poster with a code for the entrance.")}</p>
					<p className="mt-4 max-w-prose text-muted">{T("It works on phones, tablets, and computers in the browser, and you can add it to your home screen.")}</p>
					<div className="site-hero-act"><Press Href="/communities/new">{T("Start a community")}</Press><Onward Href="/faq">{T("Questions and answers")}</Onward></div>
				</div>
			</Wide></section>
		</>
	);
}
