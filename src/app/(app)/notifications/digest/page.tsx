import type { Metadata } from "next";

import { DigestView } from "@/features/inbox/digest-view";
import { GetT } from "@/server/i18n";
import { BuildDigest } from "@/server/services/digest";
import { ReadPreferences } from "@/server/services/notifications";
import { RequirePageViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Your week nearby") };
}

export default async function DigestPage(Props: { searchParams: Promise<{ period?: string }> }) {
	const [Actor, Query] = await Promise.all([RequirePageViewer(), Props.searchParams]);
	const { Digest: Frequency } = await ReadPreferences(Actor);
	const Period = Query.period === "daily" || Query.period === "weekly" ? Query.period : Frequency === "daily" ? "daily" : "weekly";
	return <DigestView Digest={await BuildDigest(Actor, Period)} Name={Actor.Name} Frequency={Frequency} />;
}
