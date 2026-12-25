import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { OrNotFound } from "@/features/market/load";
import { LostForm } from "@/features/market/lost-form";
import { GetT } from "@/server/i18n";
import { GetLost } from "@/server/services/lost";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Edit") };
}

export default async function EditLostPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Item = await OrNotFound(GetLost(Viewer, Id));
	if (!Item.IsMine) notFound();
	return (
		<>
			<PageHeader Title={T("Edit")} Back={{ Href: `/lost/${Id}`, Label: T("Back") }} />
			<LostForm Communities={[]} CommunityId={Item.CommunityId} Kind={Item.Kind as "lost"} Subject={Item.Subject as "pet"} Start={{ Id, Title: Item.Title, Description: Item.Description, Area: Item.Area, SeenAt: Item.SeenAt?.toISOString() ?? null, MediaIds: Item.Images.map((Image) => Image.Id) }} />
		</>
	);
}
