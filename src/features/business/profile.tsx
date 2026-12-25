import { BadgeCheck, ChevronDown, Clock, ExternalLink, Globe, Mail, MapPin, Phone, SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { MapView } from "@/features/discover/map-view";
import { ShareButton } from "@/features/events/event-menus";
import { SaveButton } from "@/features/feed/save-button";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import type { Translate } from "@/i18n";
import { AddDays, DayAsDate } from "@/lib/zoned";
import type { BusinessProfile } from "@/server/services/businesses";
import type { GetMyReview, ReviewItem } from "@/server/services/reviews";
import type { Viewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Badge, BackLink, Notice, Picture } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

import { Gallery } from "./gallery";
import { DayNames, FormatIntervals, HoursOn, IntervalsOf, OpenStatus, WeekdayOf } from "./hours";
import { BusinessImage, CategoryLabel, OfficialNote, OpenText, PriceLabelText, RatingText, Stars } from "./parts";
import { ReportBusiness, ReviewButton, ReviewMenu, ReviewReply } from "./review-forms";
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
			{Business.CoverId && <Picture MediaId={Business.CoverId} Alt="" IsEager Width={1600} Sizes="(max-width: 700px) 80vw, (max-width: 1120px) 100vw, 1056px" className="mb-5 aspect-[16/9] w-full rounded-lg bg-sunken object-cover sm:aspect-[3/1]" />}
			<header className="flex flex-wrap items-start gap-x-4 gap-y-4">
				<BusinessImage MediaId={Business.LogoId} Category={Business.Category} Width={160} className="size-16 rounded-md sm:size-[72px]" />
				<div className="min-w-0 flex-1 basis-56">
					<h1 className="text-2xl">{Business.Name}</h1>
					<p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
						<a href="#reviews" className="hover:underline"><RatingText Sum={Business.RatingSum} Count={Business.RatingCount} T={T} /></a>
						<span className="text-muted">{T(CategoryLabel(Business.Category))}</span>
						{Business.IsVerified && <Badge Tone="brand"><BadgeCheck aria-hidden />{T("Verified business")}</Badge>}
					</p>
					<OpenText Hours={Business.Hours} Exceptions={Business.HourExceptions} T={T} className="mt-1 block text-sm" />
				</div>
				<div className="flex flex-wrap items-center gap-2 max-sm:w-full">
					{IsOwner && <LinkButton href={`/directory/${Business.Slug}/manage`} Kind="primary" Icon={<SlidersHorizontal />}>{T("Manage business")}</LinkButton>}
					{Viewer && !IsOwner && Business.OwnerId && <ContactButton UserId={Business.OwnerId} Context={{ BusinessId: Business.Id }} Label={T("Write a message")} Kind="primary" className="max-sm:flex-1" />}
					<ShareButton Title={Business.Name} Path={`/b/${Business.Slug}`} IsPublic CommunityName="" />
					{Viewer && <SaveButton Target={{ BusinessId: Business.Id }} IsSaved={Props.IsSaved} />}
				</div>
			</header>
			<div className="mt-7 grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr]">
				{Business.Description && <div><OfficialNote Texts={[Business.Description]} T={T} className="mb-2" /><p lang={LangOf(Business.Description, T.Language)} className="max-w-prose whitespace-pre-line">{Business.Description}</p></div>}
				<div className={Cx("min-w-0 space-y-9 max-lg:order-last lg:col-start-1", Business.Description ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1")}>
					{Business.Updates.length > 0 && (
						<section>
							<h2 className="mb-2 text-lg">{T("Latest news")}</h2>
							<ul className="divide-y divide-line border-t border-line">
								{Business.Updates.slice(0, 3).map((Update) => <li key={Update.Id} className="py-3"><OfficialNote Texts={[Update.Body]} T={T} className="mb-1.5" /><p lang={LangOf(Update.Body, T.Language)} className="max-w-prose whitespace-pre-line">{Update.Body}</p><Ago Value={Update.CreatedAt} Language={T.Language} className="mt-1 block text-sm text-muted" /></li>)}
							</ul>
						</section>
					)}
					{Business.Services.length > 0 && (
						<section>
							<h2 className="mb-2 text-lg">{T("Services and prices")}</h2>
							<ul className="divide-y divide-line border-t border-line">
								{Business.Services.map((Service) => (
									<li key={Service.Id} className="flex gap-4 py-3">
										<div className="min-w-0 flex-1"><p lang={LangOf(Service.Name, T.Language)} className="font-medium">{Service.Name}</p><OfficialNote Texts={[Service.Name, Service.Description]} T={T} className="my-1" />{Service.Description && <p lang={LangOf(Service.Description, T.Language)} className="text-sm text-muted">{Service.Description}</p>}</div>
										{Service.PriceLabel && <p className="shrink-0 font-medium tabular-nums">{PriceLabelText(Service.PriceLabel, T)}</p>}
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
					<HoursTable Hours={Business.Hours} Exceptions={Business.HourExceptions} T={T} />
				</aside>
			</div>
			<footer className="mt-10 border-t border-line pt-5">
				{!Business.OwnerId && Viewer && (
					<Notice Icon={<BadgeCheck aria-hidden />} Title={Props.ClaimStatus === "pending" ? T("We are checking your request") : T("Is this your business?")} Action={<LinkButton href={`${Base}/claim`} Size="sm">{Props.ClaimStatus === "pending" ? T("See your request") : T("Claim it")}</LinkButton>} className="mb-3">
						{Props.ClaimStatus === "pending" ? T("You will get a notification when it is decided. You can add a document or take the request back.") : T("Added by a neighbor. The owner can claim it for free, then edit it and reply to reviews.")}
					</Notice>
				)}
				{Viewer && <p className="mb-2 text-sm text-muted">{T("Anyone can open the public version of this page, also without an account.")} <Link href={`/b/${Business.Slug}`} className="font-medium text-brand-ink underline underline-offset-2">{T("Open the public page")}</Link></p>}
				{Viewer && !IsOwner && <ReportBusiness BusinessId={Business.Id} />}
			</footer>
		</article>
	);
}

export function HoursTable(Props: { Hours: BusinessProfile["Hours"]; Exceptions: BusinessProfile["HourExceptions"]; T: Translate }) {
	const { T } = Props;
	const Status = OpenStatus(Props.Hours, new Date(), undefined, Props.Exceptions);
	if (!Status.IsKnown) return null;
	const Upcoming = Props.Exceptions.filter((Item) => Item.To > Status.Date && Item.From <= AddDays(Status.Date, 60)).slice(0, 6);
	const ShowDay = (Day: string) => FormatDate(DayAsDate(Day), T.Language, { day: "numeric", month: "short" });
	const Table = (
		<div>
		<table className="w-full text-sm">
			<tbody>
				{Object.entries(DayNames).map(([Day, Name]) => {
					const Date = AddDays(Status.Date, (Number(Day) - WeekdayOf(Status.Date) + 7) % 7);
					const { Intervals, Exception } = Number(Day) === Status.Today ? HoursOn(Props.Hours, Props.Exceptions, Date) : { Intervals: IntervalsOf(Props.Hours[Day]), Exception: null };
					const Weight = Number(Day) === Status.Today ? "font-semibold" : "font-normal";
					return (
						<tr key={Day}>
							<th scope="row" className={Cx("py-1 text-left", Weight)}>{T(Name)}{Number(Day) === Status.Today && <span className="sr-only"> ({T("today")})</span>}</th>
							<td className={Cx("py-1 text-right tabular-nums", Weight)}>{Intervals.length > 0 ? FormatIntervals(Intervals, T.Language) : <span className="text-muted">{T("Closed")}</span>}{Exception?.Note && <span className="block font-normal text-muted">{T(Exception.Note)}</span>}</td>
						</tr>
					);
				})}
			</tbody>
		</table>
		{Upcoming.length > 0 && (
			<div className="mt-3 border-t border-line pt-3 text-sm">
				<p className="font-medium">{T("Different hours soon")}</p>
				<ul>{Upcoming.map((Item) => <li key={Item.From} className="flex justify-between gap-3 py-1"><span>{Item.From === Item.To ? ShowDay(Item.From) : `${ShowDay(Item.From)} – ${ShowDay(Item.To)}`}{Item.Note && <span className="text-muted">, {T(Item.Note)}</span>}</span><span className="shrink-0 text-right tabular-nums">{Item.Hours.length > 0 ? FormatIntervals(Item.Hours, T.Language) : <span className="text-muted">{T("Closed")}</span>}</span></li>)}</ul>
			</div>
		)}
		</div>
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
				{Props.Viewer && <ReviewMenu ReviewId={Item.Id} IsMine={Props.IsMine} />}
			</div>
			{Item.Body && <p lang={LangOf(Item.Body, T.Language)} className="mt-2.5 max-w-prose whitespace-pre-line">{Item.Body}</p>}
			{Item.MediaIds.length > 0 && <div className="mt-3"><Gallery IsSmall Name={T("Review photo")} Photos={Item.MediaIds.map((Id) => ({ Id, Alt: "" }))} /></div>}
			<ReviewReply key={Item.Reply ?? ""} ReviewId={Item.Id} Name={Props.Business.Name} CanReply={Props.IsOwner} Reply={Item.Reply} />
		</li>
	);
}
