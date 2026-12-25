import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ClientAddress } from "@/features/account/address";
import { RegisterForm } from "@/features/account/auth-forms";
import { SafeNext } from "@/features/account/next";
import { Env } from "@/server/env";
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
	const Goal = Next.startsWith("/organizations/new") ? T("First create your account. Then we set up your organization.") : Next.startsWith("/directory/new") ? T("First create your account. Then you add your business.") : Next.startsWith("/communities/new") ? T("First create your account. Then you start your community.") : null;
	return (
		<RegisterForm Goal={Goal} IsDemo={Env.DEMO_MODE} Next={Next} Socials={await GetSocials()} Invited={await ReadIntent(null, Next, await ClientAddress())} />
	);
}
