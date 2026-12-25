import { LoadOwned } from "@/features/business/load";
import { SponsorshipForm, WithdrawButton } from "@/features/business/manage-forms";
import { ListMySponsorships, ListSponsorable, type SponsorshipItem } from "@/server/services/sponsorships";
import { Badge } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function SponsorshipsPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Viewer, Business } = await LoadOwned(Props.params);
	const [Items, Communities] = await Promise.all([ListMySponsorships(Viewer, Business.Id), ListSponsorable(Viewer, Business.Id)]);
	const State = (Item: SponsorshipItem) => {
		if (Item.Status === "pending") return <Badge Tone="amber">{T("Waiting for approval")}</Badge>;
		if (Item.Status === "rejected") return <Badge>{T("Not approved")}</Badge>;
		if (!Item.PaidAt) return <Badge Tone="amber">{T("Approved, waiting for payment")}</Badge>;
		if (Item.EndsAt < new Date()) return <Badge>{T("Ended")}</Badge>;
		return Item.StartsAt > new Date() ? <Badge Tone="sky">{T("Scheduled")}</Badge> : <Badge Tone="brand">{T("Running")}</Badge>;
	};
	return (
		<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_360px]">
			<section>
				<h2 className="mb-1 text-lg">{T("Your sponsorships")}</h2>
				{Items.length === 0 && <p className="text-muted">{T("Nothing yet. A sponsorship shows one short message to members of a community you choose.")}</p>}
				<ul className="divide-y divide-line">
					{Items.map((Item) => (
						<li key={Item.Id} className="py-4">
							<div className="flex flex-wrap items-center gap-x-3 gap-y-1"><p className="font-medium">{Item.Title}</p>{State(Item)}</div>
							{Item.Body && <p className="mt-0.5 text-sm">{Item.Body}</p>}
							<p className="mt-1 text-sm text-muted">{Item.Community.Name}, {FormatDate(Item.StartsAt, T.Language)} – {FormatDate(Item.EndsAt, T.Language)}</p>
							{Item.PaidAt && <p className="mt-1 text-sm tabular-nums">{T.Count(Item.Impressions, "Shown {n} time", "Shown {n} times")}, {T.Count(Item.Clicks, "{n} click", "{n} clicks")}</p>}
							{!Item.PaidAt && <div className="mt-1 -ml-3"><WithdrawButton Id={Item.Id} Title={Item.Title} /></div>}
						</li>
					))}
				</ul>
			</section>
			<section>
				<h2 className="mb-1 text-lg">{T("New sponsorship")}</h2>
				<p className="mb-5 text-sm text-muted">{T("We check every message before it runs. It is always labeled as sponsored, shown a few times a day at most, and people can hide it. Online payment is not available yet: after approval we agree on the price and payment with you, and nothing runs before that.")}</p>
				{Communities.length > 0 ? <SponsorshipForm BusinessId={Business.Id} Name={Business.Name} Communities={Communities} Today={new Date().toISOString().slice(0, 10)} /> : <p>{T("There is no public community near your business yet.")}</p>}
			</section>
		</div>
	);
}
