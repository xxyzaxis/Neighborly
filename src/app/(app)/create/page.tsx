import type { Metadata } from "next";

import { ComposePage } from "@/features/feed/compose-page";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Write a post") };
}

export default async function CreatePage(Props: { searchParams: Promise<{ kind?: string; community?: string; edit?: string }> }) {
	return <ComposePage Params={await Props.searchParams} />;
}
