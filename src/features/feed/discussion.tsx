import { headers } from "next/headers";

import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { LoadDiscussion } from "@/server/services/comments";
import { GetViewer } from "@/server/session";

import { Thread } from "./thread";

export async function Discussion(Props: { PostId: string }) {
	const Viewer = await GetViewer();
	const T = await GetT();
	const FocusId = /[?&]comment=([0-9a-f-]{36})/.exec((await headers()).get("x-path") ?? "")?.[1];
	const Data = Viewer ? await LoadDiscussion(Viewer, Props.PostId, { FocusId }).catch((Caught) => {
		if (Caught instanceof AppError) return null;
		throw Caught;
	}) : null;
	if (!Viewer || !Data) return <p className="border-t border-line py-5 text-sm text-muted">{T("Members of the community can read and join the discussion.")}</p>;
	return <Thread key={FocusId} Data={Data} Viewer={{ Id: Viewer.Id, Name: Viewer.Name, Image: Viewer.Image }} />;
}
