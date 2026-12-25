import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CleanCode } from "@/features/community/code";
import { CodeForm } from "@/features/community/join-card";
import { Onward } from "@/features/site/parts";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Join your community") };
}

export default async function JoinPage(Props: { searchParams: Promise<{ code?: string | string[] }> }) {
	const [T, Search] = await Promise.all([GetT(), Props.searchParams]);
	const Code = typeof Search.code === "string" ? CleanCode(Search.code) : "";
	if (Code) redirect(`/join/${Code}`);
	return (
		<div className="mx-auto w-full max-w-[420px] px-5 py-14 sm:py-20">
			<h1 className="mb-6 text-3xl">{T("Join your community")}</h1>
			<CodeForm />
			<div className="mt-10 border-t-[3px] border-ink pt-4">
				<h2 className="text-[1.375rem]!">{T("No code?")}</h2>
				<p className="mt-1.5 text-muted">{T("Look for a poster in the entrance, ask a neighbor for a link, or search by town.")}</p>
				<Onward Href="/explore">{T("Find your community")}</Onward>
			</div>
		</div>
	);
}
