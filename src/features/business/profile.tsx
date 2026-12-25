import { BadgeCheck, ChevronDown, Clock, ExternalLink, Globe, Mail, MapPin, Phone, SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { MapView } from "@/features/discover/map-view";
import { SaveButton } from "@/features/feed/save-button";
import { ContactButton } from "@/features/inbox/contact-button";
import type { Translate } from "@/i18n";
import type { BusinessProfile } from "@/server/services/businesses";
import type { GetMyReview, ReviewItem } from "@/server/services/reviews";
import type { Viewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Badge, BackLink, Notice, Picture } from "@/ui/display";
import { Ago } from "@/ui/time";

import { Gallery } from "./gallery";
import { DayNames, OpenStatus } from "./hours";
import { BusinessImage, CategoryLabel, OpenText, RatingText, Stars } from "./parts";
import { ReportBusiness, ReviewButton, ReviewMenu } from "./review-forms";
import { TrackedLink, VisitCounter } from "./visit";

type Mine = Awaited<ReturnType<typeof GetMyReview>>;
type ProfileProps = {
	Business: BusinessProfile;
	Viewer: Viewer | null;
	T: Translate;
	Reviews: { Items: ReviewItem[]; HasMore: boolean };
	Page: number;
	Ratings: { Rating: number; Total: number }[];
	Mine: Mine;
	WhyNot: string | null;
	IsSaved: boolean;
	ClaimStatus: string | null;
};

export function BusinessProfileView(Props: ProfileProps) {
	const { Business, Viewer, T } = Props;
	const IsOwner = Viewer !== null && Business.OwnerId === Viewer.Id;
	const Base = Viewer ? `/directory/${Business.Slug}` : `/b/${Business.Slug}`;
	const Contact = "flex min-h-11 items-center gap-3 rounded-md font-medium hover:text-brand-ink [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-muted";
	return (
		<article>
			<VisitCounter BusinessId={Business.Id} />
			{Viewer && <BackLink Href="/directory" Label={T("Directory")} />}
			{Business.CoverId && <Picture MediaId={Business.CoverId} Alt="" IsEager Sizes="(max-width: 1120px) 100vw, 1056px" className="mb-5 aspect-[16/9] w-full rounded-lg bg-sunken object-cover sm:aspect-[3/1]" />}
			<header className="flex flex-wrap items-start gap-x-4 gap-y-4">
				<BusinessImage MediaId={Business.LogoId} Category={Business.Category} Width={160} className="size-16 rounded-md sm:size-[72px]" />
				<div className="min-w-0 flex-1 basis-56">
					<h1 className="text-2xl">{Business.Name}</h1>
					<p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
						<a href="#reviews" className="hover:underline"><RatingText Sum={Business.RatingSum} Count={Business.RatingCount} T={T} /></a>
						<span className="text-muted">{T(CategoryLabel(Business.Category))}</span>
						{Business.IsVerified && <Badge Tone="brand"><BadgeCheck aria-hidden />{T("Verified business")}</Badge>}
					</p>
					<OpenText Hours={Business.Hours} T={T} className="mt-1 block text-sm" />
				</div>
				<div className="flex flex-wrap items-center gap-2 max-sm:w-full">
					{IsOwner && <LinkButton href={`/directory/${Business.Slug}/manage`} Kind="primary" Icon={<SlidersHorizontal />}>{T("Manage business")}</LinkButton>}
					{Viewer && !IsOwner && Business.OwnerId && <ContactButton UserId={Business.OwnerId} Context={{ BusinessId: Business.Id }} Label={T("Write a message")} Kind="primary" className="max-sm:flex-1" />}
					{Viewer && <SaveButton Target={{ BusinessId: Business.Id }} IsSaved={Props.IsSaved} />}
				</div>
			</header>
			<div className="mt-7 grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr]">
				{Business.Description && <p className="max-w-prose whitespace-pre-line">{Business.Description}</p>}
				<div className={Cx("min-w-0 space-y-9 max-lg:order-last lg:col-start-1", Business.Description ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1")}>
					{Business.Updates.length > 0 && (
						<section>
							<h2 className="mb-2 text-lg">{T("Latest news")}</h2>
							<ul className="divide-y divide-line border-t border-line">
								{Business.Updates.slice(0, 3).map((Update) => <li key={Update.Id} className="py-3"><p className="max-w-prose whitespace-pre-line">{Update.Body}</p><Ago Value={Update.CreatedAt} Language={T.Language} className="mt-1 block text-sm text-muted" /></li>)}
							</ul>
						</section>
					)}
					{Business.Services.length > 0 && (
						<section>
							<h2 className="mb-2 text-lg">{T("Services and prices")}</h2>
							<ul className="divide-y divide-line border-t border-line">
								{Business.Services.map((Service) => (
									<li key={Service.Id} className="flex gap-4 py-3">
										<div className="min-w-0 flex-1"><p className="font-medium">{Service.Name}</p>{Service.Description && <p className="text-sm text-muted">{Service.Description}</p>}</div>
										{Service.PriceLabel && <p className="shrink-0 font-medium tabular-nums">{Service.PriceLabel}</p>}
									</li>
								))}
							</ul>
						</section>
					)}
					{Business.Gallery.length > 0 && <section><h2 className="mb-3 text-lg">{T("Photos")}</h2><Gallery Photos={Business.Gallery} Name={Business.Name} /></section>}
					<Reviews {...Props} Base={Base} IsOwner={IsOwner} />
				</div>
				<aside className="space-y-7 max-lg:space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
					<section>
						<h2 className="mb-1 text-lg max-lg:sr-only">{T("Contact")}</h2>
						<ul>
							{Business.Phone && <li><TrackedLink BusinessId={Business.Id} Kind="Contacts" href={`tel:${Business.Phone.replace(/[^+\d]/g, "")}`} className={Contact}><Phone aria-hidden />{Business.Phone}</TrackedLink></li>}
							{Business.Email && <li><TrackedLink BusinessId={Business.Id} Kind="Contacts" href={`mailto:${Business.Email}`} className={Contact}><Mail aria-hidden /><span className="min-w-0 truncate">{Business.Email}</span></TrackedLink></li>}
							{Business.Website && <li><TrackedLink BusinessId={Business.Id} Kind="Clicks" href={Business.Website} target="_blank" rel="noopener nofollow ugc" className={Contact}><Globe aria-hidden /><span className="min-w-0 truncate">{new URL(Business.Website).hostname.replace(/^www\./, "")}</span><ExternalLink aria-hidden className="size-3.5!" /><span className="sr-only">{T("opens in a new window")}</span></TrackedLink></li>}
							{Business.Address && <li className={Cx(Contact, "hover:text-ink")}><MapPin aria-hidden />{Business.Address}</li>}
							{Business.ServiceArea && <li className={Cx(Contact, "hover:text-ink")}><MapPin aria-hidden /><span><span className="block text-sm font-normal text-muted">{T("Serves")}</span>{Business.ServiceArea}</span></li>}
						</ul>
					</section>
					{Business.Address && Business.Lat !== null && Business.Lng !== null && <div className="max-lg:hidden"><MapView className="h-44" Center={{ Lat: Business.Lat, Lng: Business.Lng, Zoom: 15 }} Points={[{ Id: Business.Id, Kind: "business", Lat: Business.Lat, Lng: Business.Lng, Title: Business.Name, Subtitle: Business.Address, Href: Base }]} /></div>}
					<HoursTable Hours={Business.Hours} T={T} />
				</aside>
			</div>
			<footer className="mt-10 border-t border-line pt-5">
				{!Business.OwnerId && Viewer && (
					<Notice Icon={<BadgeCheck aria-hidden />} Title={Props.ClaimStatus === "pending" ? T("We are checking your request") : T("Is this your business?")} Action={Props.ClaimStatus !== "pending" && <LinkButton href={`${Base}/claim`} Size="sm">{T("Claim it")}</LinkButton>} className="mb-3">
						{Props.ClaimStatus === "pending" ? T("You will get a notification when it is decided.") : T("Added by a neighbor. The owner can claim it for free, then edit it and reply to reviews.")}
					</Notice>
				)}
				{Viewer && !IsOwner && <ReportBusiness BusinessId={Business.Id} />}
			</footer>
		</article>
	);
}

export function HoursTable(Props: { Hours: BusinessProfile["Hours"]; T: Translate }) {
	const { T } = Props;
	const Status = OpenStatus(Props.Hours);
	if (!Status.IsKnown) return null;
	const Table = (
		<table className="w-full text-sm">
			<tbody>
				{Object.entries(DayNames).map(([Day, Name]) => {
					const Hours = Props.Hours[Day];
					const Weight = Number(Day) === Status.Today ? "font-semibold" : "font-normal";
					return (
						<tr key={Day}>
							<th scope="row" className={Cx("py-1 text-left", Weight)}>{T(Name)}{Number(Day) === Status.Today && <span className="sr-only"> ({T("today")})</span>}</th>
							<td className={Cx("py-1 text-right tabular-nums", Weight)}>{Hours ? `${Hours.Open}–${Hours.Close}` : <span className="text-muted">{T("Closed")}</span>}</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
	return (
		<>
			<details className="group lg:hidden">
				<summary className="flex min-h-11 list-none items-center gap-3 font-medium [&::-webkit-details-marker]:hidden"><Clock className="size-[18px] text-muted" aria-hidden />{T("Opening hours")}<ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden /></summary>
				{Table}
			</details>
			<section className="max-lg:hidden"><h2 className="mb-2 text-lg">{T("Opening hours")}</h2>{Table}</section>
		</>
	);
}

function Reviews(Props: ProfileProps & { Base: string; IsOwner: boolean }) {
	const { Business, Viewer, T, Mine } = Props;
	const HasAny = Business.RatingCount > 0;
	return (
		<section id="reviews" className="scroll-mt-20">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="text-lg">{T("Reviews from neighbors")}</h2>
				{Viewer && !Props.WhyNot && !Mine?.IsRemoved && <ReviewButton BusinessId={Business.Id} Name={Business.Name} Mine={Mine} />}
			</div>
			{HasAny && (
				<div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3">
					<div>
						<p className="text-3xl font-semibold tabular-nums">{(Business.RatingSum / Business.RatingCount).toLocaleString(T.Language === "sk" ? "sk-SK" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
						<p className="text-sm text-muted">{T.Count(Business.RatingCount, "{n} review", "{n} reviews")}</p>
					</div>
					<ul className="min-w-52 flex-1 space-y-1 sm:max-w-xs">
						{Props.Ratings.map((Row) => (
							<li key={Row.Rating} className="flex items-center gap-2 text-xs text-muted tabular-nums">
								<span className="w-3 text-right" aria-hidden>{Row.Rating}</span>
								<span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-sm bg-sunken"><span className="block h-full rounded-sm bg-amber" style={{ width: `${(Row.Total / Business.RatingCount) * 100}%` }} /></span>
								<span className="w-5" aria-hidden>{Row.Total}</span>
								<span className="sr-only">{`${T.Count(Row.Rating, "{n} star", "{n} stars")}: ${Row.Total}`}</span>
							</li>
						))}
					</ul>
				</div>
			)}
			{Viewer && Props.WhyNot && !Props.IsOwner && <p className="mt-3 text-sm text-muted">{Props.WhyNot}</p>}
			{Mine?.IsRemoved && <Notice Tone="amber" className="mt-4">{T("Your review was removed by a moderator. You can appeal in Settings.")}</Notice>}
			<ul className="mt-4 divide-y divide-line border-t border-line">
				{Mine && !Mine.IsRemoved && Props.Page === 1 && <Review Item={{ ...Mine, Author: { Id: Viewer!.Id, Name: Viewer!.Name, Image: Viewer!.Image } }} IsMine {...Props} />}
				{Props.Reviews.Items.map((Item) => <Review key={Item.Id} Item={Item} IsMine={false} {...Props} />)}
				{!HasAny && !Mine && <li className="py-6 text-muted">{Props.IsOwner ? T("No reviews yet. They appear here when neighbors write them.") : T("No reviews yet. If you have been here, tell neighbors how it was.")}</li>}
			</ul>
			{(Props.Reviews.HasMore || Props.Page > 1) && (
				<nav aria-label={T("Review pages")} className="mt-3 flex gap-2">
					{Props.Page > 1 && <LinkButton Size="sm" href={`${Props.Base}?reviews=${Props.Page - 1}#reviews`}>{T("Newer reviews")}</LinkButton>}
					{Props.Reviews.HasMore && <LinkButton Size="sm" href={`${Props.Base}?reviews=${Props.Page + 1}#reviews`}>{T("Older reviews")}</LinkButton>}
				</nav>
			)}
		</section>
	);
}

function Review(Props: { Item: ReviewItem; IsMine: boolean; IsOwner: boolean; Viewer: Viewer | null; Business: BusinessProfile; T: Translate }) {
	const { Item, T } = Props;
	return (
		<li className="py-5">
			<div className="flex items-center gap-3">
				<Avatar Name={Item.Author.Name} Image={Item.Author.Image} Size="sm" />
				<div className="min-w-0 flex-1">
					<p className="flex items-center gap-2 font-medium">{Item.Author.Id ? <Link href={`/u/${Item.Author.Id}`} className="truncate hover:underline">{Item.Author.Name}</Link> : <span className="truncate">{Item.Author.Name}</span>}{Props.IsMine && <Badge>{T("You")}</Badge>}</p>
					<p className="flex items-center gap-2 text-sm text-muted"><Stars Rating={Item.Rating} Label={T.Count(Item.Rating, "{n} star", "{n} stars")} /><Ago Value={Item.CreatedAt} Language={T.Language} /></p>
				</div>
				{Props.Viewer && <ReviewMenu ReviewId={Item.Id} IsMine={Props.IsMine} CanReply={Props.IsOwner} Reply={Item.Reply} />}
			</div>
			{Item.Body && <p className="mt-2.5 max-w-prose whitespace-pre-line">{Item.Body}</p>}
			{Item.MediaIds.length > 0 && <div className="mt-3"><Gallery IsSmall Name={T("Review photo")} Photos={Item.MediaIds.map((Id) => ({ Id, Alt: "" }))} /></div>}
			{Item.Reply && (
				<div className="mt-3 ml-4 border-l-2 border-line pl-4">
					<p className="text-sm font-medium">{T("Reply from {name}", { name: Props.Business.Name })}</p>
					<p className="mt-0.5 max-w-prose text-sm whitespace-pre-line">{Item.Reply}</p>
				</div>
			)}
		</li>
	);
}
