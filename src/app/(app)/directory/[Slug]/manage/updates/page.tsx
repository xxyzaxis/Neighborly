import { LoadOwned } from "@/features/business/load";
import { DeleteUpdateButton, UpdateForm } from "@/features/business/manage-forms";
import { UpgradeNotice } from "@/features/business/upgrade";
import { BusinessPlans } from "@/lib/plans";
import { Ago } from "@/ui/time";

export default async function UpdatesPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Business } = await LoadOwned(Props.params);
	if (!BusinessPlans[Business.Plan].Entitlements.Updates) return <div className="max-w-2xl"><UpgradeNotice Slug={Business.Slug} T={T} Title={T("Tell neighbors what is new")} Text={T("With Business Pro you can publish short updates: new hours, new products, a free appointment. They appear on your page and to people nearby.")} /></div>;
	return (
		<div className="max-w-2xl">
			<UpdateForm BusinessId={Business.Id} />
			<h2 className="mt-8 mb-1 text-lg">{T("Published")}</h2>
			{Business.Updates.length === 0 && <p className="text-muted">{T("Nothing published yet.")}</p>}
			<ul className="divide-y divide-line">{Business.Updates.map((Update) => <li key={Update.Id} className="flex gap-3 py-3"><div className="min-w-0 flex-1"><p className="whitespace-pre-line">{Update.Body}</p><Ago Value={Update.CreatedAt} Language={T.Language} className="text-sm text-muted" /></div><DeleteUpdateButton BusinessId={Business.Id} UpdateId={Update.Id} /></li>)}</ul>
		</div>
	);
}
