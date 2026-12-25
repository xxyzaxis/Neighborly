import type { Metadata } from "next";

import { CodeForm } from "@/features/community/join-card";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Join your community") };
}

export default async function JoinPage() {
	const T = await GetT();
	return (
		<div className="mx-auto w-full max-w-[420px] px-5 py-14 sm:py-20">
			<h1 className="mb-6 text-3xl">{T("Join your community")}</h1>
			<CodeForm />
		</div>
	);
}
