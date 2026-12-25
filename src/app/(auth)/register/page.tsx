import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ClientAddress } from "@/features/account/address";
import { RegisterForm } from "@/features/account/auth-forms";
import { SafeNext } from "@/features/account/next";
import { GetT } from "@/server/i18n";
import { ReadIntent } from "@/server/services/intent";
import { GetViewer } from "@/server/session";
import { GetSocials } from "@/server/socials";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Create an account") };
}

export default async function RegisterPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T, Viewer] = await Promise.all([Props.searchParams, GetT(), GetViewer()]);
	const Next = SafeNext(Query.next);
	if (Viewer) redirect(Next);
	return (
		<RegisterForm Next={Next} Socials={await GetSocials()} Invited={await ReadIntent(null, Next, await ClientAddress())} />
	);
}
