import { Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { StatusText } from "@/features/market/labels";
import { RenewButton } from "@/features/market/listing-controls";
import { ListingTypes } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListMyCommunities } from "@/server/permissions";
import { ListMyListings, type ListingCard } from "@/server/services/listings";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Badge, Empty, MediaUrl, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("My listings") };
}

export default async function MyListingsPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Listings = await ListMyListings(Viewer);
	const Short = (Value: Date) => FormatDate(Value, T.Language, { day: "numeric", month: "short" });
	const Mine = new Set((await ListMyCommunities(Viewer.Id)).map((Community) => Community.Id));
	const NeedsRenewal = (Item: ListingCard) => Mine.has(Item.CommunityId) && (Item.Status === "expired" || (["available", "reserved"].includes(Item.Status) && Item.ExpiresAt.getTime() < Date.now() + 5 * 86_400_000));
	const Groups = [
		{ Heading: T("Active"), Items: Listings.filter((Item) => ["available", "reserved"].includes(Item.Status)) },
		{ Heading: T("Ended"), Items: Listings.filter((Item) => Item.Status === "expired") },
		{ Heading: T("Done"), Items: Listings.filter((Item) => ["sold", "given_away"].includes(Item.Status)) },
	].filter((Group) => Group.Items.length > 0);
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("My listings")} Back={{ Href: "/market", Label: T("Marketplace") }} Actions={<LinkButton href="/market/new" Kind="primary">{T("Add a listing")}</LinkButton>} />
			{Groups.length === 0 && <Empty Icon={<Tag />} Title={T("You have no listings")} Text={T("Things you sell, lend, or give away will be here, with their status and end date.")} Action={<LinkButton href="/market/new">{T("Add a listing")}</LinkButton>} />}
			{Groups.map((Group) => (
				<section key={Group.Heading} className="mb-8">
					<h2 className="border-b border-line pb-2 text-lg">{Group.Heading} <span className="font-normal text-muted">{Group.Items.length}</span></h2>
					<ul className="divide-y divide-line">
						{Group.Items.map((Item) => (
							<li key={Item.Id} className="flex items-center gap-4 py-3">
								{Item.CoverId ? <img src={MediaUrl(Item.CoverId, 160)} alt="" loading="lazy" className="size-14 rounded-md bg-sunken object-cover" /> : <span aria-hidden className="size-14 shrink-0 rounded-md bg-sunken" />}
								<div className="min-w-0 flex-1">
									<h3 className="truncate text-base font-medium tracking-normal"><Link lang={LangOf(Item.Title, T.Language)} href={`/market/${Item.Id}`} className="hover:underline hover:underline-offset-2">{Item.Title}</Link></h3>
									<p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
										<Badge Tone={Item.Status === "available" ? "brand" : Item.Status === "reserved" ? "amber" : "neutral"}>{StatusText(T, Item.Type, Item.Status)}</Badge>
										<span>{T(ListingTypes[Item.Type])}</span>
										{!Mine.has(Item.CommunityId) && <span>{T("You are no longer in {community}", { community: Item.CommunityName })}</span>}
										{["available", "reserved"].includes(Item.Status) && <span>{T("Ends {date}", { date: Short(Item.ExpiresAt) })}</span>}
									</p>
								</div>
								{NeedsRenewal(Item) && <RenewButton Id={Item.Id} Size="sm" />}
							</li>
						))}
					</ul>
				</section>
			))}
		</div>
	);
}
