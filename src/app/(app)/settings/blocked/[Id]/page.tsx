import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ConversationsWith } from "@/features/inbox/conversations-with";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { ListConversationsWith } from "@/server/services/messages";
import { RequirePageViewer } from "@/server/session";
import { PageHeader } from "@/ui/display";

const Load = cache(async (Id: string) =>
	ListConversationsWith(await RequirePageViewer(), Id).catch((Caught) => {
		if (Caught instanceof AppError && Caught.Code === "not_found") notFound();
		throw Caught;
	}),
);

export async function generateMetadata(Props: { params: Promise<{ Id: string }> }): Promise<Metadata> {
	const [T, { Person }] = await Promise.all([GetT(), Load(decodeURIComponent((await Props.params).Id))]);
	return { title: T("Conversations with {name}", { name: Person.Name }) };
}

export default async function ConversationsWithPage(Props: { params: Promise<{ Id: string }> }) {
	const [T, { Person, Items }] = await Promise.all([GetT(), Load(decodeURIComponent((await Props.params).Id))]);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Conversations with {name}", { name: Person.Name })} Description={T("Everything they wrote to you that you have not cleared. You can report messages from any of these conversations.")} Back={{ Href: "/settings/blocked", Label: T("Blocked and muted people") }} />
			<ConversationsWith Person={Person} Items={Items} />
		</div>
	);
}
