import { DetailsForm } from "@/features/business/details-form";
import { HoursForm } from "@/features/business/hours-form";
import { LoadOwned } from "@/features/business/load";

export default async function DetailsPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Business } = await LoadOwned(Props.params);
	const { Name, Category, Description, Address, ServiceArea, Phone, Email, Website, Lat, Lng } = Business;
	return (
		<div className="grid gap-x-12 gap-y-10 lg:grid-cols-2">
			<section aria-label={T("Details")}><DetailsForm BusinessId={Business.Id} Initial={{ Name, Category, Description, Address, ServiceArea, Phone, Email, Website, Lat, Lng }} /></section>
			<section id="hours" className="scroll-mt-20"><h2 className="mb-3 text-lg">{T("Opening hours")}</h2><HoursForm BusinessId={Business.Id} Initial={Business.Hours} /></section>
		</div>
	);
}
