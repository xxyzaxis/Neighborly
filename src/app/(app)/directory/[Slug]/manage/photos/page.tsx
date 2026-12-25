import { LoadOwned } from "@/features/business/load";
import { PhotosForm } from "@/features/business/manage-forms";
import { UpgradeNotice } from "@/features/business/upgrade";
import { BusinessPlans } from "@/lib/plans";

export default async function PhotosPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Business } = await LoadOwned(Props.params);
	return (
		<div className="max-w-2xl space-y-8">
			<PhotosForm BusinessId={Business.Id} LogoId={Business.LogoId} CoverId={Business.CoverId} GalleryIds={Business.Gallery.map((Photo) => Photo.Id)} Limit={BusinessPlans[Business.Plan].Entitlements.GalleryImages} />
			{Business.Plan === "business_free" && <UpgradeNotice Slug={Business.Slug} T={T} Title={T("Show more of your work")} Text={T("Business Pro includes {n} gallery photos.", { n: BusinessPlans.business_pro.Entitlements.GalleryImages })} />}
		</div>
	);
}
