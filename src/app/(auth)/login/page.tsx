import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/features/account/auth-forms";
import { SafeNext, WithNext } from "@/features/account/next";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { Notice } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Sign in") };
}

export default async function LoginPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T, Viewer] = await Promise.all([Props.searchParams, GetT(), GetViewer()]);
	const Next = SafeNext(Query.next);
	if (Viewer) redirect(Next);
	return (
		<>
			<h1 className="text-3xl">{T("Sign in")}</h1>
			<p className="mt-2 mb-7 text-muted">{T("New here?")} <Link href={WithNext("/register", Next)} className="font-medium text-brand-ink underline underline-offset-2">{T("Create an account")}</Link></p>
			{Query.reset && <Notice Tone="brand" className="mb-5">{T("Your password is changed. Sign in with the new one.")}</Notice>}
			{Query.confirmed && <Notice Tone="brand" className="mb-5">{T("Your email is confirmed. Sign in to continue.")}</Notice>}
			<LoginForm Next={Next} HasFailed={Boolean(Query.error)} IsDemo={Env.DEMO_MODE} Socials={{ Google: Boolean(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET), Apple: Boolean(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET) }} />
		</>
	);
}
