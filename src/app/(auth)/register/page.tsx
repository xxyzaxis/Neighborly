import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { RegisterForm } from "@/features/account/auth-forms";
import { SafeNext } from "@/features/account/next";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Create an account") };
}

export default async function RegisterPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T, Viewer] = await Promise.all([Props.searchParams, GetT(), GetViewer()]);
	const Next = SafeNext(Query.next);
	if (Viewer) redirect(Next);
	return (
		<RegisterForm Next={Next} Socials={{ Google: Boolean(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET), Apple: Boolean(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET) }} />
	);
}
