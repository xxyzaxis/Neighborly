import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HelpForm } from "@/features/market/help-form";
import { OrNotFound } from "@/features/market/load";
import { GetT } from "@/server/i18n";
import { GetHelp } from "@/server/services/help";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Edit") };
}

export default async function EditHelpPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Request = await OrNotFound(GetHelp(Viewer, Id));
	if (!Request.IsMine || ["completed", "cancelled"].includes(Request.Status)) notFound();
	const { Title, Description, Category, Reward, Timing, Area } = Request;
	return (
		<>
			<PageHeader Title={T("Edit")} Back={{ Href: `/help/${Id}`, Label: T("Back") }} />
			<HelpForm Communities={[]} CommunityId={Request.CommunityId} Direction={Request.Direction} Start={{ Id, Title, Description, Category, Reward, Timing, Area }} />
		</>
	);
}
