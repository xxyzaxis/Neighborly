import { Clock, MapPin, ShieldCheck, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Discussion } from "@/features/feed/discussion";
import { SaveButton } from "@/features/feed/save-button";
import { DetectLanguage } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { Gallery } from "@/features/market/gallery";
import { DeleteButton, ItemMenu } from "@/features/market/item-menu";
import { DayToDate, PriceText, StatusText } from "@/features/market/labels";
import { RenewButton, StatusControl } from "@/features/market/listing-controls";
import { ListingTile } from "@/features/market/listing-tile";
import { LoanRequest, LoanRow } from "@/features/market/loans";
import { OrNotFound } from "@/features/market/load";
import { ListingCategories, ListingConditions, ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetListing, ListingChoices } from "@/server/services/listings";
import { ListListingLoans, LocalDay } from "@/server/services/loans";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, BackLink, Badge, Notice, VerifiedMark } from "@/ui/display";
import { Ago, FormatDate, FormatMonth } from "@/ui/time";

import { DeleteListingAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Marketplace") };
}

export default async function ListingPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Listing = await OrNotFound(GetListing(Viewer, Id));
	const Loans = Listing.Type === "borrow" ? await ListListingLoans(Viewer, Id) : null;
	const Taken = Loans?.Busy.filter((Range) => !Loans.Mine.some((Loan) => Loan.FromDate === Range.From && Loan.DueDate === Range.Due)) ?? [];
	const Short = (Value: Date) => FormatDate(Value, T.Language, { day: "numeric", month: "short" });
	const Spoken = DetectLanguage(`${Listing.Title} ${Listing.Description}`, T.Language);
	const IsClosed = ["sold", "given_away", "expired"].includes(Listing.Status);
	const Contact = { sale: T("Message the seller"), free: T("Ask for it"), wanted: T("I have one"), borrow: T("Message the owner"), service: T("Get in touch") }[Listing.Type];
	const Draft = { sale: T("Hello, is {title} still available?", { title: Listing.Title }), free: T("Hello, I would gladly take {title}. When could I pick it up?", { title: Listing.Title }), wanted: T("Hello, I might have what you are looking for: {title}.", { title: Listing.Title }), borrow: T("Hello, I have a question about {title}.", { title: Listing.Title }), service: T("Hello, I am interested in {title}.", { title: Listing.Title }) }[Listing.Type];
	const Facts = [
		{ Icon: Tag, Label: T("Category"), Value: [T(ListingCategories[Listing.Category as keyof typeof ListingCategories] ?? "Other"), Listing.Condition && T(ListingConditions[Listing.Condition])].filter(Boolean).join(", ") },
		...(Listing.Area ? [{ Icon: MapPin, Label: T("Pickup area"), Value: Listing.Area }] : []),
		...(Listing.Availability ? [{ Icon: Clock, Label: T("When it suits"), Value: Listing.Availability }] : []),
	];
	return (
		<>
			<BackLink Href="/market" Label={T("Marketplace")} />
			<div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_340px]">
				{Listing.Images.length > 0 && <div className="min-w-0 lg:col-start-1"><Gallery Images={Listing.Images} Title={Listing.Title} /></div>}
				<aside className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
					<div className="space-y-5 lg:sticky lg:top-6">
						<div>
							<div className="mb-2 flex items-center gap-2">
								<span className="text-sm text-muted">{T(ListingTypes[Listing.Type])} · {Listing.CommunityName}</span>
								<span className="-my-2 ml-auto"><ItemMenu Person={Listing.Seller} PostId={Listing.PostId} CommunityId={Listing.CommunityId} IsMine={Listing.IsMine} BackHref="/market/mine" EditHref={Listing.IsLeft ? undefined : `/market/${Id}/edit`} Delete={{ Work: DeleteListingAction.bind(null, Id), Label: T("Delete"), Title: T("Delete this listing?"), Text: T("It disappears for everyone, together with the comments. If it found a new owner, change the status instead."), Done: T("Listing deleted.") }} /></span>
							</div>
							<h1 lang={Spoken} className="text-2xl break-words">{Listing.Title}</h1>
							<p className="mt-1.5 flex flex-wrap items-center gap-2 text-xl font-semibold"><span className={Listing.Type === "wanted" ? "text-clay" : Listing.Type === "free" || Listing.Type === "borrow" ? "text-brand-ink" : undefined}>{PriceText(T, Listing)}</span>{Listing.Status !== "available" && <Badge Tone={Listing.Status === "reserved" ? "amber" : "neutral"}>{StatusText(T, Listing.Type, Listing.Status)}</Badge>}</p>
							<p className="mt-1 text-sm text-muted">{T("Listed")} <Ago Value={Listing.CreatedAt} Language={T.Language} /></p>
						</div>
						{Listing.IsLeft ? (
							<div className="space-y-4 border-y border-line py-4">
								<Notice Title={T("You are no longer in {community}", { community: Listing.CommunityName })}>{Listing.Status === "expired" ? T("It ended when you left, so only you can see it. You can delete it.") : T("Members still see this until you delete it.")}</Notice>
								<DeleteButton Work={DeleteListingAction.bind(null, Id)} Title={T("Delete this listing?")} Text={T("It disappears for everyone, together with the comments.")} Done={T("Listing deleted.")} BackHref="/market/mine" />
							</div>
						) : Listing.IsMine ? (
							<div className="space-y-4 border-y border-line py-4">
								{Listing.Status === "expired" ? <Notice Tone="amber" Title={T("This listing has ended")} Action={<RenewButton Id={Id} Size="sm" />}>{T("Only you can see it. Renew it if it is still available.")}</Notice> : <StatusControl Id={Id} Type={Listing.Type} Status={Listing.Status} Options={ListingChoices[Listing.Type]} />}
								{!IsClosed && <div className="flex items-center justify-between gap-3 text-sm text-muted"><span>{T("Visible until {date}", { date: Short(Listing.ExpiresAt) })}</span><RenewButton Id={Id} Size="sm" /></div>}
								<LinkButton href={`/market/${Id}/edit`} className="w-full">{T("Edit listing")}</LinkButton>
							</div>
						) : IsClosed ? (
							<Notice Title={T("No longer available")} Action={<SaveButton Target={{ ListingId: Id }} IsSaved={Listing.IsSaved} IsIconOnly />}>{T("Have a look at what else neighbors offer.")}</Notice>
						) : (
							<div className="space-y-2">
								{Loans && Loans.Mine.length === 0 && Listing.Status === "available" && <LoanRequest ListingId={Id} Title={Listing.Title} Today={LocalDay()} Latest={LocalDay(90)} Busy={Loans.Busy} />}
								<div className="flex gap-2"><ContactButton UserId={Listing.Seller.Id} Context={{ ListingId: Id }} Label={Contact} Draft={Draft} Kind={Loans ? "secondary" : "primary"} className="flex-1" /><SaveButton Target={{ ListingId: Id }} IsSaved={Listing.IsSaved} IsIconOnly /></div>
							</div>
						)}
						{Loans && !Listing.IsMine && Loans.Mine.map((Loan) => <div key={Loan.Id} className="border-y border-line"><LoanRow HideItem Loan={Loan} ViewerId={Viewer.Id} Today={LocalDay()} /></div>)}
						{Loans && !Listing.IsMine && Taken.length > 0 && (
							<div className="text-sm">
								<p className="font-medium">{T("Already taken")}</p>
								<ul className="mt-1 text-muted">{Taken.map((Range) => <li key={Range.From}>{Short(DayToDate(Range.From))}{Range.From !== Range.Due && <> – {Short(DayToDate(Range.Due))}</>}</li>)}</ul>
							</div>
						)}
						<dl className="space-y-2.5 text-sm">{Facts.map((Fact) => <div key={Fact.Label} className="flex gap-2.5"><dt className="flex w-32 shrink-0 items-start gap-2 text-muted"><Fact.Icon className="mt-0.5 size-4 shrink-0" aria-hidden />{Fact.Label}</dt><dd className="min-w-0 break-words">{Fact.Value}</dd></div>)}</dl>
						{!Listing.IsMine && (
							<Link href={`/u/${Listing.Seller.Id}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-hover">
								<Avatar Name={Listing.Seller.Name} Image={Listing.Seller.Image} />
								<span className="min-w-0">
									<span className="flex items-center gap-1 font-medium"><span className="truncate">{Listing.Seller.Name}</span>{Listing.Seller.IsVerified && <VerifiedMark Label={T("Verified resident")} />}</span>
									<span className="block text-sm text-muted">{[Listing.Seller.JoinedAt && T("Here since {date}", { date: FormatMonth(Listing.Seller.JoinedAt, T.Language) }), Listing.Seller.Finished > 0 && T.Count(Listing.Seller.Finished, "{n} item passed on", "{n} items passed on")].filter(Boolean).join(" · ")}</span>
								</span>
							</Link>
						)}
						{!Listing.IsMine && !IsClosed && (
							<details className="border-t border-line pt-1 text-sm">
								<summary className="flex min-h-11 list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden"><ShieldCheck className="size-4 text-brand" aria-hidden />{T("Meeting safely")}</summary>
								<ul className="list-disc space-y-1 pb-2 pl-10 text-muted">
									<li>{T("Meet in a public place or a shared part of the building.")}</li>
									<li>{T("Look at the item before you pay. Never send a deposit to someone you have not met.")}</li>
									<li>{T("Do not share codes, card details, or links that ask you to receive money.")}</li>
									<li>{T("Neighborly does not handle payments and cannot refund them.")}</li>
								</ul>
							</details>
						)}
					</div>
				</aside>
				<div className="min-w-0 space-y-8 lg:col-start-1">
					{Listing.Description && <section><h2 className="sr-only">{T("Description")}</h2><p lang={Spoken} className="max-w-prose text-base break-words whitespace-pre-line">{Listing.Description}</p></section>}
					{Loans && Listing.IsMine && (
						<section>
							<h2 className="border-b border-line pb-2 text-lg">{T("Loans and requests")}</h2>
							{Loans.Incoming.length === 0 ? <p className="py-4 text-muted">{T("No requests yet. We will tell you when someone asks.")}</p> : <div className="divide-y divide-line">{Loans.Incoming.map((Loan) => <LoanRow key={Loan.Id} HideItem Loan={Loan} ViewerId={Viewer.Id} Today={LocalDay()} />)}</div>}
						</section>
					)}
					<Discussion PostId={Listing.PostId} />
				</div>
			</div>
			{Listing.More.length > 0 && (
				<section className="mt-12 border-t border-line pt-6">
					<h2 className="mb-4 text-lg">{T("More from {name}", { name: Listing.Seller.Name })}</h2>
					<div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5">{Listing.More.map((Item) => <ListingTile key={Item.Id} T={T} Item={Item} />)}</div>
				</section>
			)}
		</>
	);
}
