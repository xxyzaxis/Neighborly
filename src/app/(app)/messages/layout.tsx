import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Inbox } from "@/features/inbox/inbox";
import { GetT } from "@/server/i18n";
import { ListConversations } from "@/server/services/messages";
import { RequirePageViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Messages") };
}

export default async function MessagesLayout(Props: { children: ReactNode }) {
	return <Inbox Initial={await ListConversations(await RequirePageViewer())}>{Props.children}</Inbox>;
}
