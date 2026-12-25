import type { Metadata } from "next";
import type { ReactNode } from "react";

import { OpenPlatform } from "@/features/platform/guard";
import { PlatformNav } from "@/features/platform/nav";
import { GetT } from "@/server/i18n";
import { CountQueues } from "@/server/services/platform";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Platform administration"), robots: { index: false } };
}

export default async function PlatformLayout(Props: { children: ReactNode }) {
	const { Viewer } = await OpenPlatform("support");
	const Counts = await CountQueues(Viewer);
	return (
		<div className="lg:grid lg:grid-cols-[172px_minmax(0,1fr)] lg:gap-8 xl:gap-10">
			<PlatformNav Role={Viewer.PlatformRole as "support" | "moderator" | "admin"} Counts={Counts} />
			<div className="min-w-0">{Props.children}</div>
		</div>
	);
}
