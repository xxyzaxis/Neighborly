import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { LanguageSwitch } from "@/features/site/language-switch";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Logo } from "@/ui/logo";

export const metadata: Metadata = { robots: { index: false } };

export default async function AuthLayout(Props: { children: ReactNode }) {
	const T = await GetT();
	return (
		<div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
			<div className="flex min-h-dvh flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-10">
				<header className="flex h-12 items-center justify-between"><Link href="/" className="rounded-md"><Logo /></Link><LanguageSwitch /></header>
				<main className="mx-auto w-full max-w-[400px] flex-1 py-10 sm:py-16">{Env.PUBLIC_DEMO ? (
					<>
						<h1 className="text-3xl">{T("There are no accounts here")}</h1>
						<p className="mt-2 mb-7 text-muted">{T("This is a public demo with made-up people. It does not take emails or passwords and sends nothing. Pick one of the people and look around as them.")}</p>
						<LinkButton href={T.Language === "sk" ? "/sk/demo" : "/demo"} prefetch={false} Kind="primary" Size="lg">{T("Pick a person")}</LinkButton>
					</>
				) : Props.children}</main>
				<footer className="flex flex-wrap gap-x-5 text-sm text-muted">
					{[[T("Terms"), "/terms"], [T("Privacy"), "/privacy"], [T("Help"), "/support"]].map(([Label, Href]) => <Link key={Href} href={Href!} className="inline-flex min-h-8 items-center hover:text-ink pointer-coarse:min-h-11">{Label}</Link>)}
				</footer>
			</div>
			<aside aria-hidden className="relative hidden overflow-hidden border-l border-line bg-sunken lg:block">
				<img src={`/preview/home-wide-${T.Language}-light.webp`} alt="" loading="lazy" className="absolute top-[14%] left-[10%] w-[1180px] max-w-none rounded-lg border border-line shadow-float dark:hidden" />
				<img src={`/preview/home-wide-${T.Language}-dark.webp`} alt="" loading="lazy" className="absolute top-[14%] left-[10%] hidden w-[1180px] max-w-none rounded-lg border border-line shadow-float dark:block" />
			</aside>
		</div>
	);
}
