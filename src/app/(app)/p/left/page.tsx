import { DoorOpen } from "lucide-react";
import type { Metadata } from "next";

import { LeftBehind } from "@/features/feed/left-behind";
import { GetT } from "@/server/i18n";
import { ListLeftBehind } from "@/server/services/saved";
import { RequirePageViewer } from "@/server/session";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Left behind") };
}

export default async function LeftPage() {
	const Viewer = await RequirePageViewer();
	const [T, Left] = await Promise.all([GetT(), ListLeftBehind(Viewer)]);
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("Left behind")} Description={T("What you wrote in communities you left. Their members still see it until you delete it.")} />
			{Left.Posts.length + Left.Comments.length === 0 ? <Empty Icon={<DoorOpen />} Title={T("Nothing left behind")} Text={T("You have no posts or comments in communities you left.")} /> : <LeftBehind {...Left} />}
		</div>
	);
}
