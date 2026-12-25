import { LoadOwned } from "@/features/business/load";
import { ServicesForm } from "@/features/business/manage-forms";
import { UpgradeNotice } from "@/features/business/upgrade";
import { BusinessPlans } from "@/lib/plans";

export default async function ServicesPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Business } = await LoadOwned(Props.params);
	return (
		<div className="max-w-2xl space-y-8">
			<ServicesForm BusinessId={Business.Id} Initial={Business.Services.map(({ Name, Description, PriceLabel }) => ({ Name, Description, PriceLabel }))} Limit={BusinessPlans[Business.Plan].Entitlements.Services} />
			{Business.Plan === "business_free" && <UpgradeNotice Slug={Business.Slug} T={T} Title={T("List everything you offer")} Text={T("Business Pro includes {n} services.", { n: BusinessPlans.business_pro.Entitlements.Services })} />}
		</div>
	);
}
