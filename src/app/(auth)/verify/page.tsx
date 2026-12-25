import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ResendButton, ResendForm } from "@/features/account/auth-forms";
import { SafeNext, WithNext } from "@/features/account/next";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Confirm your email") };
}

export default async function VerifyPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T, Viewer] = await Promise.all([Props.searchParams, GetT(), GetViewer()]);
	const Next = SafeNext(Query.next);
	if (Viewer?.EmailVerified && !Viewer.OnboardedAt) redirect(WithNext("/onboarding", Next));
	if (!Viewer && Query.done && !Query.error) redirect(`/login?confirmed=1&next=${encodeURIComponent(Next)}`);
	if (Viewer?.EmailVerified) {
		return (
			<>
				<h1 className="text-3xl">{T("Your email is confirmed")}</h1>
				<p className="mt-2 mb-7 text-muted">{T("You can now post, comment, and message your neighbors.")}</p>
				<LinkButton href={Next} Kind="primary" Size="lg">{T("Continue")}</LinkButton>
			</>
		);
	}
	return (
		<>
			<h1 className="text-3xl">{Query.error ? T("This link no longer works") : T("Confirm your email")}</h1>
			<p className="mt-2 mb-7 text-muted">{Viewer ? T("We send the link to {email}. It works for one hour.", { email: Viewer.Email }) : T("Enter the email you signed up with and we will send a new link.")}</p>
			{Viewer ? <ResendButton Email={Viewer.Email} Next={Next} Kind="primary" /> : <ResendForm Next={Next} />}
		</>
	);
}
