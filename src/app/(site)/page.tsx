import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { JsonLd } from "@/features/site/json-ld";
import { PageMeta } from "@/features/site/metadata";
import { Onward, Shot, Wide } from "@/features/site/parts";
import { PlaceSearch } from "@/features/site/place-search";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Notice } from "@/ui/display";
import { LogoMark } from "@/ui/logo";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return { ...PageMeta(T("A better neighborhood starts here."), T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live."), "/"), title: { absolute: `Neighborly: ${T("your neighborhood, finally connected")}` } };
}

export default async function LandingPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [T, Viewer, Query] = await Promise.all([GetT(), GetViewer(), Props.searchParams]);
	if (Viewer) redirect("/home");
	const Day = [
		{ Time: "7:40", Title: T("No hot water on Tuesday"), Text: T("The administrator posts one official notice. It stays on top until it expires, and she can see how many people have read it."), Image: "notice", Alt: T("An official announcement in the app") },
		{ Time: "10:15", Title: T("The sofa does not fit in the elevator"), Text: T("Martin asks for two pairs of hands. Two neighbors answer before lunch, and there is strudel afterwards."), Image: "help", Alt: T("A request for help with responses") },
		{ Time: "14:30", Title: T("Oskar turns up behind the school"), Text: T("The lost dog notice reached the streets around, not just one stairwell. It is marked as solved and stops circulating."), Image: null, Alt: "" },
		{ Time: "17:00", Title: T("The armchair moves two floors down"), Text: T("Sold to someone you can wave to. No shipping, no strangers with a courier link, no phone number in public."), Image: "market", Alt: T("Things neighbors sell, lend, and give away") },
		{ Time: "19:00", Title: T("Runners meet at the park gate"), Text: T("Everyone who said yes got a reminder. The new resident came along for the first time."), Image: "event", Alt: T("An event with people who are coming") },
	];
	const Compare = [
		[T("An important notice"), T("Scrolls away under forty replies"), T("Stays on top until it expires")],
		[T("Your phone number"), T("Seen by the whole group"), T("Never shown to anyone")],
		[T("Someone new moves in"), T("Starts with an empty chat"), T("Finds the rules, events, and earlier answers")],
		[T("A drill you want to borrow"), T("Ask again every time"), T("Look in the lending list")],
		[T("Thirty people talking"), T("Your phone buzzes all evening"), T("You choose what may reach you")],
	];
	return (
		<>
			<JsonLd Data={{ "@type": "WebSite", name: "Neighborly", url: Env.APP_URL, inLanguage: ["en", "sk"], description: T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live.") }} />
			{Query.deleted && <Wide className="pt-6"><Notice Tone="brand">{T("Your account was deleted. Take care, and thank you for being here.")}</Notice></Wide>}
			<Wide className="grid items-end gap-x-12 gap-y-6 pt-12 pb-10 sm:pt-20 lg:grid-cols-12 lg:pb-14">
				<h1 className="text-[2.75rem] leading-[1.02] tracking-[-0.035em] sm:text-[4rem] lg:col-span-7 lg:text-[4.75rem]">{T("A better neighborhood starts here.")}</h1>
				<div className="lg:col-span-5 lg:pb-2">
					<p className="max-w-[46ch] text-lg text-muted">{T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live.")}</p>
					<div className="mt-6 flex flex-wrap gap-2"><LinkButton href="/register" Kind="primary" Size="lg">{T("Join your community")}</LinkButton><LinkButton href="/explore" Size="lg">{T("Explore Neighborly")}</LinkButton></div>
				</div>
			</Wide>
			<section aria-label={T("What the app looks like")} className="overflow-hidden border-y border-line bg-sunken">
				<Wide className="relative pt-8 sm:pt-12">
					<div className="overflow-hidden rounded-t-lg border border-b-0 border-line max-sm:hidden"><Shot Name="home" Width={1360} Height={860} IsEager Alt={T("The home page of a neighborhood with announcements, posts, and upcoming events")} className="aspect-[1360/760] w-full object-cover object-top" /></div>
					<div className="mx-auto w-[78%] overflow-hidden rounded-t-lg border border-b-0 border-line bg-canvas shadow-float sm:absolute sm:right-14 sm:bottom-0 sm:w-[23%]"><Shot Name="phone" Width={390} Height={760} IsEager Alt={T("The same neighborhood on a phone")} className="aspect-[390/700] w-full object-cover object-top" /></div>
				</Wide>
			</section>
			<Wide><p className="py-3 text-sm text-muted">{T("The real app, showing a made-up neighborhood.")}</p></Wide>

			<Wide className="pt-16 sm:pt-24">
				<div className="grid gap-x-12 gap-y-3 lg:grid-cols-12"><h2 className="text-3xl tracking-[-0.025em] sm:text-4xl lg:col-span-7">{T("One ordinary day")}</h2><p className="max-w-prose text-base text-muted lg:col-span-5 lg:pt-2">{T("An example with invented people. The things that happen are the ones neighbors told each other in stairwells long before phones.")}</p></div>
				<ol className="mt-10 border-t border-line">
					{Day.map((Item) => (
						<li key={Item.Time} className="grid gap-x-12 gap-y-4 border-b border-line py-9 lg:grid-cols-12 lg:py-12">
							<div className="flex gap-6 lg:col-span-5 lg:gap-10">
								<time dateTime={Item.Time.padStart(5, "0")} className="w-12 shrink-0 pt-1 font-mono text-sm text-brand-ink tabular-nums">{Item.Time}</time>
								<div><h3 className="text-xl tracking-tight">{Item.Title}</h3><p className="mt-2 max-w-prose text-base text-muted">{Item.Text}</p></div>
							</div>
							{Item.Image && <div className="overflow-hidden rounded-lg border border-line bg-canvas max-lg:ml-18 max-sm:ml-0 lg:col-span-7"><Shot Name={Item.Image} Width={760} Height={360} Alt={Item.Alt} className="aspect-[4/3] w-full object-cover object-top-left sm:aspect-[792/354]" /></div>}
						</li>
					))}
				</ol>
			</Wide>

			<Wide className="pt-20 sm:pt-28">
				<h2 className="max-w-[22ch] text-3xl tracking-[-0.025em] sm:text-4xl">{T("Why not just a group chat?")}</h2>
				<p className="mt-3 max-w-prose text-base text-muted">{T("Chats are good for talking. They are poor at being found, being quiet, and being private.")}</p>
				<dl className="mt-8 divide-y divide-line border-y border-line sm:hidden">
					{Compare.map(([Situation, Chat, Here]) => <div key={Situation} className="py-4"><dt className="text-base font-medium">{Situation}</dt><dd className="mt-1 text-muted"><span className="sr-only">{T("Group chat")}: </span>{Chat}</dd><dd className="mt-0.5 flex gap-2"><LogoMark className="mt-0.5 size-[18px]" /><span className="sr-only">Neighborly: </span>{Here}</dd></div>)}
				</dl>
				<div className="mt-8 max-sm:hidden">
					<table className="w-full text-left text-base">
						<thead><tr className="border-b border-line-strong text-sm"><th scope="col" className="w-[28%] py-3 pr-6 font-medium"><span className="sr-only">{T("Situation")}</span></th><th scope="col" className="w-[34%] py-3 pr-6 font-medium text-muted">{T("Group chat")}</th><th scope="col" className="py-3 font-medium text-brand-ink">Neighborly</th></tr></thead>
						<tbody className="divide-y divide-line">{Compare.map(([Situation, Chat, Here]) => <tr key={Situation}><th scope="row" className="py-4 pr-6 font-medium">{Situation}</th><td className="py-4 pr-6 text-muted">{Chat}</td><td className="py-4">{Here}</td></tr>)}</tbody>
					</table>
				</div>
			</Wide>

			<section data-theme="dark" className="mt-20 border-y border-line bg-canvas text-ink sm:mt-28">
				<Wide className="grid gap-x-12 gap-y-10 py-16 sm:py-24 lg:grid-cols-12">
					<div className="lg:col-span-5"><h2 className="text-3xl tracking-[-0.025em] sm:text-4xl">{T("Close to home, not on display")}</h2><p className="mt-4 max-w-prose text-base text-muted">{T("A neighborhood app knows roughly where you live. That is a reason to collect less, not more.")}</p><Onward Href="/privacy" className="mt-5">{T("Read what we keep and for how long")}</Onward></div>
					<dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:col-span-7">
						{[
							[T("No addresses"), T("Your profile has a name and the communities you share. Never your email, your address, or when you were last online.")],
							[T("No selling of data"), T("We earn from plans for communities and businesses. Ads are local, labeled, and chosen by place, not by who you are.")],
							[T("Members only"), T("Posts belong to their community. Search engines and strangers do not see them.")],
							[T("Leave whenever you like"), T("Download everything as a file. Delete the account yourself, without writing to anyone.")],
						].map(([Term, Text]) => <div key={Term}><dt className="text-lg font-semibold tracking-tight">{Term}</dt><dd className="mt-1.5 text-muted">{Text}</dd></div>)}
					</dl>
				</Wide>
			</section>

			<Wide className="pt-20 sm:pt-28">
				<h2 className="text-3xl tracking-[-0.025em] sm:text-4xl">{T("Who starts one")}</h2>
				<ul className="mt-8 divide-y divide-line border-y border-line">
					{[
						[T("Someone in the building"), T("Free for a building or a street. Two minutes to set up, a poster with a code for the entrance, and you are running."), "/how-it-works", T("How it works")],
						[T("A property manager or a town"), T("Official announcements, reports with a status, and several communities in one place."), "/for-organizations", T("For organizations")],
						[T("The bakery on the corner"), T("A free page with hours and reviews. Neighbors write to you directly."), "/for-business", T("For business")],
					].map(([Term, Text, Href, Label]) => <li key={Href} className="grid items-baseline gap-x-12 gap-y-1.5 py-7 lg:grid-cols-12"><h3 className="text-xl tracking-tight lg:col-span-4">{Term}</h3><p className="max-w-prose text-base text-muted lg:col-span-5">{Text}</p><div className="lg:col-span-3 lg:text-right"><Onward Href={Href!}>{Label}</Onward></div></li>)}
				</ul>
			</Wide>

			<Wide className="py-20 sm:py-28">
				<div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-12">
					<div className="lg:col-span-6"><h2 className="text-3xl tracking-[-0.025em] sm:text-4xl">{T("Is your neighborhood here already?")}</h2><p className="mt-3 max-w-prose text-base text-muted">{T("Look up your town. If nobody has started yet, you can be the first.")}</p></div>
					<div className="lg:col-span-6"><PlaceSearch Label={T("Your town or neighborhood")} IsLabelHidden /></div>
				</div>
			</Wide>
		</>
	);
}
