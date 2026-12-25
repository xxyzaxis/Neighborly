import Link from "next/link";

import { LoadOwned } from "@/features/business/load";
import { SponsorshipForm, StopButton, WithdrawButton } from "@/features/business/manage-forms";
import { ListMySponsorships, ListSponsorable, type SponsorshipItem } from "@/server/services/sponsorships";
import { Badge, Notice } from "@/ui/display";
import { FormatDate, FormatPrice } from "@/ui/time";

export default async function SponsorshipsPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Viewer, Business } = await LoadOwned(Props.params);
	const [Items, Communities] = await Promise.all([ListMySponsorships(Viewer, Business.Id), ListSponsorable(Viewer, Business.Id)]);
	const State = (Item: SponsorshipItem) => {
		if (Item.Status === "pending") return <Badge Tone="amber">{T("Waiting for approval")}</Badge>;
		if (Item.Status === "rejected") return <Badge>{T("Not approved")}</Badge>;
		if (Item.StoppedAt) return <Badge>{T("Stopped")}</Badge>;
		if (Item.EndsAt < new Date()) return <Badge>{T("Ended")}</Badge>;
		if (Item.PausedAt) return <Badge Tone="amber">{T("Paused, waiting for a check")}</Badge>;
		if (!Item.PaidAt) return <Badge Tone="amber">{T("Approved, waiting for payment")}</Badge>;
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
							{Item.PriceCents !== null && <p className="mt-1 text-sm">{Item.PaidCents === null ? T("Agreed price: {price}", { price: FormatPrice(Item.PriceCents, T.Language) }) : T("Paid {price}", { price: FormatPrice(Item.PaidCents, T.Language) })}</p>}
							{Item.Status === "approved" && !Item.PaidAt && !Item.StoppedAt && <p className="mt-1 text-sm text-muted">{T("It starts after we receive the payment, and it then runs for the whole length you chose. There is no online payment yet.")} <Link href="/support?topic=business" className="font-medium text-brand-ink underline underline-offset-2">{T("Ask how to pay")}</Link></p>}
							{Item.PaidAt && <p className="mt-1 text-sm tabular-nums">{T.Count(Item.Impressions, "Shown {n} time", "Shown {n} times")}, {T.Count(Item.Clicks, "{n} click", "{n} clicks")}</p>}
							{Item.PausedAt && !Item.StoppedAt && Item.EndsAt > new Date() && <p className="mt-1 text-sm text-muted">{T("You changed the name, category, or picture, so we check the message again. The paused time is added at the end.")}</p>}
							{!Item.PaidAt && Item.Status !== "rejected" && <div className="mt-1 -ml-3"><WithdrawButton Id={Item.Id} Title={Item.Title} /></div>}
							{Item.PaidAt && Item.Status === "approved" && !Item.StoppedAt && Item.EndsAt > new Date() && <div className="mt-2"><StopButton Id={Item.Id} Title={Item.Title} /></div>}
						</li>
					))}
				</ul>
			</section>
			<section>
				<h2 className="mb-1 text-lg">{T("New sponsorship")}</h2>
				<p className="mb-5 text-sm text-muted">{T("We check every message before it runs. It is always labeled as sponsored, shown a few times a day at most, and people can hide it. You can stop it at any time.")}</p>
				<Notice className="mb-5" Title={T("How the price is set")}>{T("There is no price list and no online payment yet. Sending this costs nothing and commits you to nothing. If we approve the message, we write to you with a price for the community and length you chose. It runs only after you agree and pay.")}</Notice>
				<p className="mb-5 text-sm text-muted">{T("Members see the name and picture we approved. If you change them, the message pauses until we check it again.")}</p>
				{Communities.length > 0 ? <SponsorshipForm BusinessId={Business.Id} Name={Business.Name} MediaId={Business.LogoId ?? Business.CoverId} Communities={Communities} Today={new Date().toISOString().slice(0, 10)} /> : <p>{T("There is no public community near your business yet.")}</p>}
			</section>
		</div>
	);
}
