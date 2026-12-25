import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { JsonLd } from "@/features/site/json-ld";
import { PageMeta } from "@/features/site/metadata";
import { Facade, Ladder, Plate } from "@/features/site/facade";
import { Onward, Shot, Wide } from "@/features/site/parts";
import { PlaceSearch } from "@/features/site/place-search";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { Notice } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return { ...PageMeta(T("Someone three doors down has a ladder."), T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live."), "/"), title: { absolute: `Neighborly: ${T("your neighborhood, finally connected")}` } };
}

export default async function LandingPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [T, Viewer, Query] = await Promise.all([GetT(), GetViewer(), Props.searchParams]);
	if (Viewer) redirect("/home");
	const IsSlovak = T.Language === "sk";
	const Price = (Amount: number) => (IsSlovak ? `${Amount} €` : `€${Amount}`);
	const Pairs: { Topic: string; Chat: { Text: string; Kind?: "mine" | "key" }[]; Here: string }[] = [
		{ Topic: T("An important notice"), Chat: [{ Text: T("Anyone watching the match?") }, { Text: T("No hot water on Tuesday, 8 to 14"), Kind: "key" }, { Text: T("What a goal") }, { Text: "😂😂😂" }], Here: T("Stays on top until it expires") },
		{ Topic: T("Your phone number"), Chat: [{ Text: T("+421 9•• ••• ••• joined using the link"), Kind: "key" }, { Text: T("Who is this?") }, { Text: T("Someone from the second floor?") }], Here: T("Never shown to anyone") },
		{ Topic: T("Someone new moves in"), Chat: [{ Text: T("You cannot see messages sent before you joined"), Kind: "key" }, { Text: T("Hi, where do I leave the cardboard?"), Kind: "mine" }, { Text: T("We talked about this last month") }], Here: T("Finds the rules, events, and earlier answers") },
		{ Topic: T("A drill you want to borrow"), Chat: [{ Text: T("Does anyone have a drill?"), Kind: "mine" }, { Text: T("Try asking Jozef") }, { Text: T("Does anyone have a drill? Third try"), Kind: "key" }], Here: T("Look in the lending list") },
		{ Topic: T("Thirty people talking"), Chat: [{ Text: T("Good night") }, { Text: T("Good night") }, { Text: T("46 unread messages"), Kind: "key" }, { Text: T("Good night") }], Here: T("You choose what may reach you") },
	];
	const Goods = [
		{ Image: "bike", Name: T("City bike with a child seat"), Tag: Price(140) },
		{ Image: "ficus", Name: T("Two small ficus trees"), Tag: T("Free") },
		{ Image: "drill", Name: T("Cordless drill"), Tag: T("To borrow") },
		{ Image: "sewing", Name: T("Grandma's sewing machine"), Tag: Price(90) },
	];
	const Claims = [
		[T("No public home addresses"), T("Your profile has a name and the communities you share. Never your email, your address, or when you were last online.")],
		[T("No selling of data"), T("We earn from plans for communities and businesses. Ads are local, labeled, and chosen by place, not by who you are.")],
		[T("Not in search engines"), T("Posts belong to their community. Search engines and strangers do not see them.")],
		[T("Your data as a file"), T("Download everything you have written and shared, whenever you like.")],
		[T("Leave without asking"), T("Delete the account yourself, without writing to anyone.")],
	];
	return (
		<>
			<JsonLd Data={{ "@type": "WebSite", name: "Neighborly", url: Env.APP_URL, inLanguage: ["en", "sk"], description: T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live.") }} />
			{Query.deleted && <Wide className="py-4"><Notice Tone="brand">{T("Your account was deleted. Take care, and thank you for being here.")}</Notice></Wide>}

			<section className="site-hero">
				<div className="site-hero-grid">
					<div className="site-hero-copy max-lg:px-[var(--gutter)]">
						<h1>{T("Someone three doors down has a ladder.")}</h1>
						<p className="site-lead">{T("Neighborly is where your building and your street post the notices, ask for a hand, lend the drill, and plan the evening. Private, and only for the people in it.")}</p>
						<div className="site-hero-act"><Link href="/join" className="site-press">{T("Join your community")}</Link><Onward Href="/how-it-works">{T("See how it works")}</Onward></div>
					</div>
					<Facade T={T} />
				</div>
				<Ladder />
				<div className="site-ground" />
			</section>
			<Wide><p className="pt-3 text-sm text-muted">{T("The windows show the real app. Lipová 12 and everyone in it are made up.")}</p></Wide>

			<Wide className="pt-[var(--gap-section)] pb-10">
				<h2 className="max-w-[11em]">{T("Meanwhile, on an ordinary day")}</h2>
				<p className="site-lead mt-5">{T("An example with invented people. The things that happen are the ones neighbors told each other in stairwells long before phones.")}</p>
			</Wide>
			<ol>
				<li className="site-moment site-m-water"><span className="site-street" aria-hidden /><Wide>
					<time dateTime="07:40"><Plate>7:40</Plate></time>
					<div className="site-m-body">
						<div className="col-span-full min-[900px]:col-span-5"><h3>{T("No hot water on Tuesday")}</h3><p>{T("The administrator posts one official notice. It stays on top until it expires, and she can see how many people have read it.")}</p></div>
						<div className="site-sheet site-unroll col-span-full min-[900px]:col-span-7"><Shot Name="notice" Alt={T("An official announcement in the app")} /></div>
					</div>
				</Wide></li>
				<li className="site-moment site-m-sofa"><span className="site-street" aria-hidden /><Wide>
					<time dateTime="10:15"><Plate>10:15</Plate></time>
					<div className="site-m-body">
						<div className="site-sheet site-unroll col-span-full aspect-[780/710] min-[900px]:col-span-5 max-[899px]:order-2"><Shot Name="help" Form="narrow" Alt={T("A request for help with responses")} /></div>
						<div className="col-span-full min-[900px]:col-span-7"><h3 className="lg:text-[clamp(3rem,4.6vw,5.25rem)]!">{T("The sofa does not fit in the elevator")}</h3><p>{T("Martin asks for two pairs of hands. Two neighbors answer before lunch, and there is strudel afterwards.")}</p></div>
					</div>
				</Wide></li>
				<li className="site-moment site-m-dog"><span className="site-street" aria-hidden /><Wide>
					<time dateTime="14:30"><Plate>14:30</Plate></time>
					<div className="site-m-body">
						<div className="col-span-full min-[900px]:col-span-6"><h3>{T("Oskar turns up behind the school")}</h3><p>{T("The lost dog notice reached the streets around, not just one stairwell. It is marked as solved and stops circulating.")}</p></div>
						<div className="site-sheet site-enter col-span-full rotate-[1.4deg] min-[900px]:col-span-5 min-[900px]:col-start-8"><Shot Name="lost" Form="narrow" Alt={T("A lost dog notice marked as reunited")} /></div>
					</div>
				</Wide></li>
				<li className="site-moment site-m-chair"><span className="site-street" aria-hidden /><Wide>
					<time dateTime="17:00"><Plate>17:00</Plate></time>
					<div className="site-m-body">
						<div className="site-photo site-unroll col-span-full aspect-[5/3.4] min-[900px]:col-span-8"><img src="/site/armchair.webp" width={1100} height={733} loading="lazy" decoding="async" alt={T("An orange armchair by a window")} /><span className="site-tag right-4 bottom-5 lg:text-[2.25rem]">{Price(75)}</span></div>
						<div className="col-span-full min-[900px]:col-span-4"><h3>{T("The armchair moves two floors down")}</h3><p>{T("Sold to someone you can wave to. No shipping, no strangers with a courier link, no phone number in public.")}</p></div>
					</div>
				</Wide></li>
				<li className="site-moment site-m-run" data-night><span className="site-street" aria-hidden /><Wide>
					<time dateTime="18:30"><Plate>18:30</Plate></time>
					<div className="site-m-body items-end!">
						<div className="col-span-full min-[900px]:col-span-7"><h3 className="lg:text-[clamp(3rem,5vw,5.75rem)]!">{T("Runners meet at the park gate")}</h3><p>{T("Everyone who said yes got a reminder. The new resident came along for the first time.")}</p></div>
						<div className="site-window site-enter col-span-full aspect-[780/470] max-w-sm min-[900px]:col-span-4 min-[900px]:col-start-9"><div className="site-pane"><Shot Name="event" Form="narrow" Alt={T("An event with people who are coming")} /></div></div>
					</div>
				</Wide></li>
			</ol>

			<section className="site-section"><Wide>
				<h2 className="max-w-[12em]">{T("What people actually open it for")}</h2>
				<div className="site-spread mt-14">
					<article className="site-story site-lead-story">
						<span className="site-label">{T("Announcements")}</span>
						<h3>{T("The street is closed until Friday. Everyone knows.")}</h3>
						<p className="mt-4">{T("Official notices look different from posts, stay until they expire, and can go to a single entrance. When something changes, people are told what.")}</p>
						<div className="site-sheet site-enter mt-7"><Shot Name="urgent" Alt={T("An urgent official notice about a closed street")} /></div>
					</article>
					<article className="site-story site-s-events">
						<span className="site-label">{T("Events")}</span>
						<h3>{T("Something to walk to")}</h3>
						<ul className="site-dates">
							{[["27", T("Courtyard punch and board games"), T("Sunday, by the linden tree")], ["29", T("Tuesday easy 5 km"), T("Park gate by the tram stop")], ["30", T("Residents' meeting: elevator and courtyard"), T("Common room, ground floor")], ["31", T("Fix your bike together"), T("Behind the community center")]].map(([Day, Name, Place]) => <li key={Day}><b>{Day}</b><span><span className="block leading-snug font-semibold">{Name}</span><span className="text-[0.9375rem] text-muted">{Place}</span></span></li>)}
						</ul>
						<p className="mt-5">{T("Say you are coming, join the waitlist, get one reminder, add it to your own calendar.")}</p>
					</article>
					<article className="site-story site-s-help">
						<span className="site-label">{T("Helping each other")}</span>
						<ul className="site-asks">
							{[[T("Two people to carry a sofa up to the third floor"), T("needs help")], [T("Math homework for grades 5 to 9"), T("offers help")], [T("Someone to walk with my mother to the doctor"), T("needs help")]].map(([Text, Kind]) => <li key={Text} className="site-enter">{Text}<span>{Kind}</span></li>)}
						</ul>
						<p className="mt-7">{T("No fees, no ratings, no gig economy. You ask, somebody nearby says yes, and at the end there is a thank-you.")}</p>
					</article>
					<article className="site-story site-s-market">
						<span className="site-label">{T("Marketplace")}</span>
						<ul className="site-goods">{Goods.map((Item) => <li key={Item.Image} className="site-photo"><img src={`/site/${Item.Image}.webp`} alt={Item.Name} width={800} height={800} loading="lazy" decoding="async" /><span className="site-tag">{Item.Tag}</span></li>)}</ul>
						<div className="mt-6 grid gap-x-12 gap-y-2 lg:grid-cols-12"><h3 className="min-[900px]:col-span-6">{T("Sell it, give it, lend it. All within walking distance.")}</h3><p className="min-[900px]:col-span-5 min-[900px]:col-start-8">{T("Agree on a time in a message and hand it over on the stairs. Borrowed things have a return date, so nobody has to ask twice.")}</p></div>
					</article>
					<article className="site-story site-s-talk">
						<span className="site-label">{T("Conversations")}</span>
						<h3>{T("Questions that get answered once")}</h3>
						<ul className="site-talk">
							<li><strong className="font-semibold">Zuzana</strong><br />{T("Can we leave the stroller under the stairs?")}</li>
							<li><strong className="font-semibold">Lucia</strong><br />{T("Yes, on the left side, so the door to the cellar stays free.")}</li>
							<li><strong className="font-semibold">Jozef</strong><br />{T("I will move my bike, then there is room for two.")}</li>
						</ul>
						<p className="mt-6">{T("The answer stays under the question. The next family with a stroller finds it.")}</p>
					</article>
					<article className="site-story site-s-quiet">
						<span className="site-label">{T("Quiet")}</span>
						<h3>{T("Open it, see what matters, close it")}</h3>
						<p className="mt-4">{T("No endless feed and no counting of how long you stay. Choose what may notify you, or read one letter a week with what happened around you.")}</p>
					</article>
				</div>
			</Wide></section>

			<section className="site-versus site-section"><Wide>
				<div className="grid gap-x-12 gap-y-4 lg:grid-cols-12"><h2 className="min-[900px]:col-span-7">{T("Why not just a group chat?")}</h2><p className="site-lead min-[900px]:col-span-5 lg:pt-3">{T("Chats are good for talking. They are poor at being found, being quiet, and being private.")}</p></div>
				<dl className="site-pairs">
					{Pairs.map((Pair) => (
						<div key={Pair.Topic} className="site-pair">
							<dt>{Pair.Topic}</dt>
							<dd><span className="sr-only">{T("Group chat")}: </span><ul className="site-chat">{Pair.Chat.map((Line, Position) => <li key={Position} className={Line.Kind === "mine" ? "is-mine" : Line.Kind === "key" ? "is-key" : undefined}>{Line.Text}</li>)}</ul></dd>
							<dd className="site-answer"><span className="sr-only">Neighborly: </span>{Pair.Here}</dd>
						</div>
					))}
				</dl>
			</Wide></section>

			<section className="site-private site-section" data-night><Wide>
				<div><h2>{T("Close to home, not on display")}</h2><p className="site-lead mt-5">{T("A neighborhood app knows roughly where you live. That is a reason to collect less, not more.")}</p><Onward Href="/privacy" className="mt-6">{T("Read what we keep and for how long")}</Onward></div>
				<ul className="site-bells">{Claims.map(([Term, Text]) => <li key={Term}><div><strong>{Term}</strong><p>{Text}</p></div><i aria-hidden /></li>)}</ul>
			</Wide></section>

			<section className="site-section"><Wide>
				<h2 className="mb-12 max-w-[11em]">{T("It takes one person to start")}</h2>
				<div className="site-who">
					<article className="site-poster pt-12!"><h3>{T("Someone in the building")}</h3><span className="site-code">{T("YOUR-CODE")}</span><p className="mt-0!">{T("Free for a building or a street. Two minutes to set up, a poster with a code for the entrance, and you are running.")}</p><Link href="/how-it-works" className="site-go">{T("How it works")}<ArrowRight className="size-4" aria-hidden /></Link><span className="site-tabs" aria-hidden>{Array.from({ length: 8 }, (_Unused, Position) => <span key={Position}>{T("YOUR-CODE")}</span>)}</span></article>
					<article className="site-estate" data-night>
						<svg viewBox="0 0 420 170" aria-hidden>{[0, 1, 2, 3].map((House) => <g key={House} transform={`translate(${8 + House * 104} ${[44, 20, 62, 34][House]})`}><path d={`M0 0h84v${[126, 150, 108, 136][House]}H0Z`} fill="#1d463a" />{Array.from({ length: 12 }, (_Unused, Position) => <rect key={Position} x={10 + (Position % 3) * 24} y={12 + Math.floor(Position / 3) * 24} width="14" height="14" fill={Position === [4, 2, 7, 3][House] ? "#f4bc52" : "#2c5b4b"} />)}</g>)}<path d="M0 170h420" stroke="#f3f0e6" strokeWidth="3" /></svg>
						<h3>{T("A property manager or a town")}</h3><p>{T("One notice, every building it concerns. Read counts, faults with a status and a responsible person, room bookings, and exports for the owners' meeting.")}</p><Link href="/for-organizations" className="site-go">{T("For organizations")}<ArrowRight className="size-4" aria-hidden /></Link>
					</article>
					<article className="site-shop"><h3>{T("The bakery on the corner")}</h3><p>{T("A free page with hours and reviews. Neighbors write to you directly.")}</p><div className="site-hours" aria-hidden><div><span>{T("Mon to Fri")}</span><span>6:00–17:00</span></div><div><span>{T("Saturday")}</span><span>7:00–12:00</span></div></div><Link href="/for-business" className="site-go">{T("For business")}<ArrowRight className="size-4" aria-hidden /></Link></article>
				</div>
			</Wide></section>

			<Wide className="pb-8">
				<div className="site-sign">
					<h2 className="max-w-[12em]">{T("Is your neighborhood here already?")}</h2>
					<div className="site-sign-row"><p>{T("Look up your town. If nobody has started yet, you can be the first.")}</p><div className="site-sign-field" data-place-search><PlaceSearch Label={T("Your town or neighborhood")} IsLabelHidden /></div></div>
				</div>
			</Wide>
		</>
	);
}
