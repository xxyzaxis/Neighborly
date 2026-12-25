import Link from "next/link";

import { BusinessImage, OfficialNote } from "@/features/business/parts";
import { SponsorshipButtons } from "@/features/platform/forms";
import { OpenPlatform, type Search } from "@/features/platform/guard";
import { Nothing, Pager } from "@/features/platform/parts";
import { ListSponsorships } from "@/server/services/sponsorships";
import { Badge, PageHeader, Tabs } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

export default async function SponsorshipsPage(Props: { searchParams: Search }) {
	const { Viewer, T } = await OpenPlatform("moderator");
	const Search = await Props.searchParams;
	const Status = Search.show === "approved" || Search.show === "rejected" ? Search.show : "pending";
	const { Items, HasMore } = await ListSponsorships(Viewer, { Status, Page: Number(Search.page) || 1 });
	const Views = [{ Key: "pending", Label: T("Waiting") }, { Key: "approved", Label: T("Approved") }, { Key: "rejected", Label: T("Declined") }];
	return (
		<div>
			<PageHeader Title={T("Sponsorships")} Description={T("Always shown with a label, only in one community, and never aimed at sensitive topics. Decline anything misleading.")} />
			<Tabs Label={T("Filter")} Items={Views.map((View) => ({ Label: View.Label, Href: `/platform/sponsorships?show=${View.Key}`, IsActive: Status === View.Key }))} />
			{Items.length === 0 ? <Nothing>{Status === "pending" ? T("No sponsorships are waiting.") : T("Nothing here yet.")}</Nothing> : (
				<ul className="divide-y divide-line">
					{Items.map((Item) => (
						<li key={Item.Id} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
							<div className="min-w-0">
								<h2 className="flex flex-wrap items-center gap-2 font-semibold">{Item.Title}{Item.StoppedAt ? <Badge>{T("Stopped")}</Badge> : Item.PausedAt && <Badge Tone="amber">{T("Paused, new look")}</Badge>}{Item.Status === "approved" && (Item.PaidAt ? <Badge Tone="brand">{Item.PaidCents === null ? T("Paid") : T("Paid {price}", { price: FormatPrice(Item.PaidCents, T.Language) })}</Badge> : <Badge Tone="amber">{T("Not paid")}</Badge>)}</h2>
								{Item.Body && <p className="mt-1 break-words">{Item.Body}</p>}
								<p className="mt-1.5 text-sm text-muted"><Link href={`/directory/${Item.Business.Slug}`} className="font-medium text-ink hover:underline">{Item.Business.Name}</Link> · {T("in {community}", { community: Item.Community.Name })} · {FormatDate(Item.StartsAt, T.Language)} – {FormatDate(Item.EndsAt, T.Language)}</p>
								{Item.Status === "approved" && <p className="mt-1 text-sm text-muted">{Item.PriceCents === null ? T("Approved before prices were recorded. Enter the amount with the payment.") : T("Agreed price: {price}", { price: FormatPrice(Item.PriceCents, T.Language) })}</p>}
								<OfficialNote Texts={[Item.Title, Item.Body]} T={T} className="mt-2" />
								<div className="mt-3 flex flex-wrap gap-x-8 gap-y-3 text-sm">
									{Item.ShownName !== null && <Look Label={T("Approved look")} Name={Item.ShownName} MediaId={Item.ShownMediaId} Category={Item.ShownCategory ?? Item.Business.Category} />}
									{(Item.ShownName === null || (Item.PausedAt && !Item.StoppedAt)) && <Look Label={Item.PausedAt ? T("New look") : T("How it will look")} Name={Item.Business.Name} MediaId={Item.Business.MediaId} Category={Item.Business.Category} />}
								</div>
								{Item.PaidAt && <p className="text-sm text-muted">{T.Count(Item.Impressions, "{n} view", "{n} views")} · {T.Count(Item.Clicks, "{n} click", "{n} clicks")}</p>}
							</div>
							<SponsorshipButtons Id={Item.Id} Title={Item.Title} Status={Item.Status} PriceCents={Item.PriceCents} IsPaid={Item.PaidAt !== null} IsPaused={Item.PausedAt !== null && Item.StoppedAt === null} IsLive={Item.StoppedAt === null && Item.EndsAt > new Date()} CanRecordPayment={Viewer.PlatformRole === "admin"} />
						</li>
					))}
				</ul>
			)}
			<Pager T={T} Path="/platform/sponsorships" Search={Search} HasMore={HasMore} />
		</div>
	);
}

function Look(Props: { Label: string; Name: string; MediaId: string | null; Category: string }) {
	return <div className="flex items-center gap-3"><BusinessImage MediaId={Props.MediaId} Category={Props.Category} Width={160} className="size-12 rounded-md" /><span><span className="block text-muted">{Props.Label}</span><span className="block font-medium">{Props.Name}</span></span></div>;
}
