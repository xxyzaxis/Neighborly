import type { Metadata } from "next";

import { ResetForm } from "@/features/account/auth-forms";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Choose a new password"), referrer: "no-referrer" };
}

export default async function ResetPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T] = await Promise.all([Props.searchParams, GetT()]);
	const Token = typeof Query.token === "string" && !Query.error ? Query.token : null;
	return (
		<>
			<h1 className="text-3xl">{Token ? T("Choose a new password") : T("This link no longer works")}</h1>
			<p className="mt-2 mb-7 text-muted">{Token ? T("Saving it signs you out on all other devices.") : T("Links work once and only for one hour. Ask for a new one.")}</p>
			{Token ? <ResetForm Token={Token} /> : <LinkButton href="/forgot" Kind="primary" Size="lg">{T("Get a new link")}</LinkButton>}
		</>
	);
}
