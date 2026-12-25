import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ConfirmEmail } from "@/features/account/confirm-email";
import { SafeNext, WithNext } from "@/features/account/next";
import { Pwa } from "@/features/inbox/pwa";
import { Opened } from "@/features/inbox/opened";
import { DemoBar } from "@/features/site/demo-bar";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { RequirePageViewer } from "@/server/session";
import { CountUnread } from "@/server/shell";
import { FormatDate } from "@/ui/time";
import { BottomBar, SideBar, StatusBanner, TopBar } from "@/ui/shell/navigation";
import { PageFrame, ShellProvider } from "@/ui/shell/place";
import { UnreadProvider } from "@/ui/shell/unread";

export default async function AppLayout(Props: { children: ReactNode }) {
	const Viewer = await RequirePageViewer();
	if (!Viewer.OnboardedAt) redirect(WithNext("/onboarding", SafeNext((await headers()).get("x-path"))));
	const [T, Scope, Unread] = await Promise.all([GetT(), GetScope(Viewer.Id), CountUnread(Viewer.Id)]);
	const Communities = Scope.Communities.map((Community) => ({ Id: Community.Id, Slug: Community.Slug, Name: Community.Name, Kind: Community.Kind, LogoId: Community.LogoId, CanManage: Community.Role !== "member" }));
	const Person = { Id: Viewer.Id, Name: Viewer.Name, Image: Viewer.Image, IsPlatform: Viewer.PlatformRole !== "user", Theme: Viewer.Theme };
	const Active = Scope.Active?.Id ?? null;
	const IsSuspended = Viewer.SuspendedUntil !== null && Viewer.SuspendedUntil > new Date();
	return (
		<UnreadProvider Initial={Unread}>
			{!Env.PUBLIC_DEMO && <Pwa />}
			<Opened />
			<DemoBar />
			<ShellProvider Communities={Communities} ActiveId={Active}>
				<div data-accent={Scope.Active?.Accent} className="min-h-dvh lg:grid lg:grid-cols-[clamp(248px,15.5rem,32vw)_minmax(0,1fr)]">
					<a href="#content" className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{T("Skip to content")}</a>
					<SideBar Person={Person} />
					<div className="flex min-w-0 flex-col">
						<TopBar Person={Person} />
						{IsSuspended ? (
							<StatusBanner Tone="danger" Text={T("Your account is suspended until {date}. You can read, but not post.", { date: FormatDate(Viewer.SuspendedUntil!, Viewer.Language) })} Href="/settings/appeals" Label={T("See the reason or appeal")} />
						) : !Viewer.EmailVerified ? (
							<ConfirmEmail Email={Viewer.Email} />
						) : null}
						<main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1120px] flex-1 px-4 pt-5 pb-[calc(var(--bottom-bar)+2.5rem)] outline-none sm:px-6 lg:px-8 lg:pt-8 lg:pb-12"><PageFrame>{Props.children}</PageFrame></main>
					</div>
					<BottomBar />
				</div>
			</ShellProvider>
		</UnreadProvider>
	);
}
