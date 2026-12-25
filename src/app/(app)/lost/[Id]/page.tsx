import { CircleCheck, PawPrint, ShieldQuestion } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Discussion } from "@/features/feed/discussion";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { Gallery } from "@/features/market/gallery";
import { ItemMenu } from "@/features/market/item-menu";
import { OrNotFound } from "@/features/market/load";
import { ResolveButton } from "@/features/market/lost-steps";
import { GetT } from "@/server/i18n";
import { GetLost } from "@/server/services/lost";
import { RequirePageViewer } from "@/server/session";
import { Cx } from "@/ui/cx";
import { BackLink, MediaUrl } from "@/ui/display";
import { FormatDate } from "@/ui/time";

import { DeleteLostAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Lost & found") };
}

export default async function LostDetailPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Item = await OrNotFound(GetLost(Viewer, Id));
	const IsLost = Item.Kind === "lost";
	const IsPet = Item.Subject === "pet";
	const FirstName = Item.AuthorName.split(" ")[0]!;
	const Facts = [
		{ Label: IsLost ? T("Last seen near") : T("Found near"), Value: Item.Area },
		...(Item.SeenAt ? [{ Label: IsLost ? T("Last seen on") : T("Found on"), Value: FormatDate(Item.SeenAt, T.Language, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) }] : []),
	];
	return (
		<>
			<BackLink Href="/lost" Label={T("Lost & found")} />
			<article className={Cx("grid gap-x-12 gap-y-6", Item.Images.length > 0 && "md:grid-cols-[minmax(0,420px)_minmax(0,1fr)]")}>
				{Item.Images.length > 0 && <Gallery Images={Item.Images} Title={Item.Title} Shape="tall" />}
				<div className={Cx("min-w-0", Item.Images.length === 0 && "max-w-2xl")}>
					<div className="flex items-start justify-between gap-3">
						<p className={Cx("text-3xl font-semibold tracking-tight sm:text-4xl", Item.ResolvedAt ? "text-brand" : IsLost ? "text-clay" : "text-brand")}>{Item.ResolvedAt ? T("Reunited") : IsLost ? T("Lost") : T("Found")}</p>
						<ItemMenu Person={{ Id: Item.AuthorId, Name: Item.AuthorName }} PostId={Item.PostId} CommunityId={Item.CommunityId} IsMine={Item.IsMine} BackHref="/lost" EditHref={`/lost/${Id}/edit`} Delete={{ Work: DeleteLostAction.bind(null, Id), Label: T("Delete"), Title: T("Delete this post?"), Text: T("If it has been found, mark it instead. Neighbors like to hear good news."), Done: T("Deleted.") }} />
					</div>
					<h1 lang={LangOf(Item.Title, T.Language)} className="mt-1 text-2xl break-words">{Item.Title}</h1>
					<dl className="mt-5 space-y-3 border-y border-line py-4">{Facts.map((Fact) => <div key={Fact.Label}><dt className="text-sm text-muted">{Fact.Label}</dt><dd className="text-lg font-medium break-words first-letter:uppercase">{Fact.Value}</dd></div>)}</dl>
					{Item.Description && <p lang={LangOf(Item.Description, T.Language)} className="mt-4 max-w-prose text-base break-words whitespace-pre-line">{Item.Description}</p>}
					<p className="mt-4 text-sm text-muted">{T("Posted by")} <Link href={`/u/${Item.AuthorId}`} className="font-medium text-ink hover:underline">{Item.AuthorName}</Link> · {Item.CommunityName}</p>
					<div className="mt-5 max-w-sm space-y-3">
						{Item.ResolvedAt && <p className="flex items-center gap-2 font-medium text-brand-ink"><CircleCheck className="size-5" aria-hidden />{T("Solved on {date}", { date: FormatDate(Item.ResolvedAt, T.Language, { day: "numeric", month: "long" }) })}</p>}
						{Item.IsMine ? <ResolveButton Id={Id} IsResolved={Item.ResolvedAt !== null} IsLost={IsLost} /> : !Item.ResolvedAt && <ContactButton UserId={Item.AuthorId} Label={IsLost ? (IsPet ? T("I have seen this pet") : T("I may have it")) : T("It could be mine")} Draft={IsLost ? T("Hello {name}, I think I saw this: {title}.", { name: FirstName, title: Item.Title }) : T("Hello {name}, this could be mine: {title}. I can describe it.", { name: FirstName, title: Item.Title })} Kind="primary" className="w-full" />}
						{!IsLost && !Item.ResolvedAt && <p className="flex items-start gap-2 text-sm text-muted"><ShieldQuestion className="mt-0.5 size-4 shrink-0" aria-hidden />{Item.IsMine ? T("Before you hand it over, ask for a detail that is not in the post.") : T("Expect to be asked for a detail that is not in the post.")}</p>}
						{IsPet && IsLost && !Item.ResolvedAt && !Item.IsMine && <p className="flex items-start gap-2 text-sm text-muted"><PawPrint className="mt-0.5 size-4 shrink-0" aria-hidden />{T("Do not chase a frightened animal. Take a photo, note the place, and write.")}</p>}
					</div>
				</div>
			</article>
			{Item.Matches.length > 0 && (
				<section className="mt-10 border-t border-line pt-5">
					<h2 className="text-lg">{T("Could it be one of these?")}</h2>
					<ul className="mt-3 grid gap-4 sm:grid-cols-3">{Item.Matches.map((Match) => <li key={Match.Id}><Link href={`/lost/${Match.Id}`} className="group flex items-center gap-3">{Match.CoverId ? <img src={MediaUrl(Match.CoverId, 160)} alt="" className="size-16 rounded-md bg-sunken object-cover" /> : <span aria-hidden className="flex size-16 shrink-0 items-center justify-center rounded-md bg-sunken text-line-strong"><PawPrint className="size-5" /></span>}<span className="min-w-0"><span lang={LangOf(Match.Title, T.Language)} className="line-clamp-2 font-medium group-hover:underline">{Match.Title}</span><span className="block truncate text-sm text-muted">{Match.Kind === "lost" ? T("Lost") : T("Found")} · {Match.Area}</span></span></Link></li>)}</ul>
				</section>
			)}
			<div className="mt-10 max-w-2xl"><Discussion PostId={Item.PostId} /></div>
		</>
	);
}
