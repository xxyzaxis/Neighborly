import type { Metadata } from "next";
import Link from "next/link";

import { ForgotForm } from "@/features/account/auth-forms";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { BackLink, Notice } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Reset your password") };
}

export default async function ForgotPage() {
	const T = await GetT();
	return (
		<>
			<BackLink Href="/login" Label={T("Sign in")} />
			<h1 className="text-3xl">{T("Reset your password")}</h1>
			{Env.SMTP_URL && <p className="mt-2 mb-7 text-muted">{T("Enter your email and we will send you a link to choose a new password.")}</p>}
			{!Env.SMTP_URL && <Notice Tone="amber" className="mt-5">{T("Email is not set up on this server, so we cannot send a link. Write to support instead.")} <Link href="/support?topic=account" className="font-medium underline underline-offset-2">{T("Write to us")}</Link></Notice>}
			{Env.SMTP_URL && <ForgotForm />}
		</>
	);
}
