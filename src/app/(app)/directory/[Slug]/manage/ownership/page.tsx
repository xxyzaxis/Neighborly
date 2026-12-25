import { LoadOwned } from "@/features/business/load";
import { OwnershipTools } from "@/features/business/ownership";

export default async function OwnershipPage(Props: { params: Promise<{ Slug: string }> }) {
	const { Business } = await LoadOwned(Props.params);
	return <OwnershipTools BusinessId={Business.Id} Slug={Business.Slug} Name={Business.Name} />;
}
