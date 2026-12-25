import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CleanCode } from "@/features/community/code";
import { CodeForm } from "@/features/community/join-card";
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
		</div>
	);
}
