import { Bell, ChevronRight, CircleHelp, CreditCard, Database, Gavel, KeyRound, Languages, Lock, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { SignOutButton } from "@/features/account/sign-out";
import { GetT } from "@/server/i18n";
import { CountIgnored } from "@/server/services/profiles";
import { RequirePageViewer } from "@/server/session";
import { Avatar, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Settings") };
}

export default async function SettingsPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Ignored = await CountIgnored(Viewer);
	const Groups: [string, [ReactNode, string, string, string][]][] = [
		[T("You and Neighborly"), [
			[<Languages key="i" />, T("Language and theme"), T.Language === "sk" ? "Slovenčina" : "English", "/settings/appearance"],
			[<Bell key="i" />, T("Notifications"), T("What reaches you, and how"), "/settings/notifications"],
			[<CreditCard key="i" />, T("Subscriptions"), T("Plans and invoices"), "/settings/subscriptions"],
		]],
		[T("Privacy and safety"), [
			[<Lock key="i" />, T("Privacy"), T("Who sees what, who can write to you"), "/settings/privacy"],
			[<UserX key="i" />, T("Blocked and muted people"), Ignored > 0 ? T.Count(Ignored, "{n} person", "{n} people") : T("Nobody"), "/settings/blocked"],
			[<Gavel key="i" />, T("Decisions and appeals"), T("Moderation decisions about you"), "/settings/appeals"],
		]],
		[T("Account"), [
			[<KeyRound key="i" />, T("Sign-in and security"), Viewer.EmailVerified ? T("Email, password, devices") : T("Your email is not confirmed yet"), "/settings/security"],
			[<Database key="i" />, T("Your data"), T("Download a copy or delete your account"), "/settings/data"],
			[<CircleHelp key="i" />, T("Help and support"), T("Answers and a way to write to us"), "/settings/support"],
		]],
	];
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("Settings")} />
			<Link href="/settings/profile" className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4 hover:bg-hover">
				<Avatar Name={Viewer.Name} Image={Viewer.Image} Size="lg" />
				<span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{Viewer.Name}</span><span className="block text-muted">{T("Name, photo, interests, place")}</span></span>
				<ChevronRight className="size-5 text-muted" aria-hidden />
			</Link>
			{Groups.map(([Heading, Rows]) => (
				<section key={Heading} className="mt-8">
					<h2 className="text-sm font-medium text-muted">{Heading}</h2>
					<ul className="mt-1 divide-y divide-line border-y border-line">
						{Rows.map(([Icon, Label, Hint, Href]) => (
							<li key={Href}>
								<Link href={Href} className="group flex min-h-16 items-center gap-4 py-2.5 [&>svg:first-child]:size-5 [&>svg:first-child]:text-muted">
									{Icon}
									<span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4"><span className="block font-medium group-hover:underline group-hover:underline-offset-2 sm:w-60">{Label}</span><span className="block text-sm text-muted sm:flex-1">{Hint}</span></span>
									<ChevronRight className="size-4 text-muted" aria-hidden />
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}
			<SignOutButton />
		</div>
	);
}
