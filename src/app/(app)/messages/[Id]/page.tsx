import { notFound } from "next/navigation";

import { Thread } from "@/features/inbox/thread";
import { AppError } from "@/server/errors";
import { ReadThread } from "@/server/services/messages";
import { RequirePageViewer } from "@/server/session";

export default async function ThreadPage(Props: { params: Promise<{ Id: string }> }) {
	const [Actor, { Id }] = await Promise.all([RequirePageViewer(), Props.params]);
	const Found = await ReadThread(Actor, Id).catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	});
	return <Thread key={Id} Initial={Found} />;
}
