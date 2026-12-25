import { DetailsForm } from "@/features/business/details-form";
import { HoursForm } from "@/features/business/hours-form";
import { LoadOwned } from "@/features/business/load";
import { CategoryLabel } from "@/features/business/parts";
import { Today } from "@/lib/zoned";
import { GetBusinessHome, GetLastChange } from "@/server/services/businesses";
import { Notice } from "@/ui/display";

export default async function DetailsPage(Props: { params: Promise<{ Slug: string }> }) {
	const { T, Viewer, Business } = await LoadOwned(Props.params);
	const [Home, Change] = await Promise.all([GetBusinessHome(Viewer, Business.Id), GetLastChange(Viewer, Business.Id)]);
	const Near = Home.Place ?? Home.Suggested;
	const Waiting = Change?.Status === "pending" ? Change : null;
	const { Name, Category } = Waiting ?? Business;
	const { Description, Address, ServiceArea, Phone, Email, Website, Lat, Lng } = Business;
	return (
		<div className="grid gap-x-12 gap-y-10 lg:grid-cols-2">
			<section aria-label={T("Details")}>
				{Waiting && <Notice Tone="amber" className="mb-5" Title={T("We are checking your new name or category")}>{T("Neighbors still see {name}, {category}. Everything else you change here appears at once. Enter the old name and category to take the request back.", { name: Business.Name, category: T(CategoryLabel(Business.Category)) })}</Notice>}
				{Change?.Status === "rejected" && Change.Name !== Business.Name && <Notice className="mb-5" Title={T("The name {name} was not approved", { name: Change.Name })}>{T(Change.DecisionNote)}</Notice>}
				<DetailsForm key={`${Name}|${Category}`} BusinessId={Business.Id} Live={{ Name: Business.Name, Category: Business.Category, Description, Address, ServiceArea, Phone, Email, Website, PlaceId: Home.Place?.Id ?? null, Lat, Lng }} LiveName={Business.IsVerified ? Business.Name : undefined} Place={Home.Place} Center={Near ? { Lat: Near.Lat, Lng: Near.Lng, Zoom: 14 } : undefined} Initial={{ Name, Category, Description, Address, ServiceArea, Phone, Email, Website, Lat, Lng }} />
			</section>
			<section id="hours" className="scroll-mt-20"><h2 className="mb-3 text-lg">{T("Opening hours")}</h2><HoursForm BusinessId={Business.Id} Initial={Business.Hours} Exceptions={Business.HourExceptions} Today={Today()} /></section>
		</div>
	);
}
