import type { Metadata } from "next";
import { headers } from "next/headers";

import { Connections, DeviceList, EmailForm, PasswordForm, Section } from "@/features/account/settings";
import { Auth } from "@/server/auth";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { HasPassword, ListConnections, ListSessions } from "@/server/services/account";
import { RequirePageViewer } from "@/server/session";
import { Notice, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Sign-in and security") };
}

export default async function SecurityPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Viewer, T, Query] = await Promise.all([RequirePageViewer(), GetT(), Props.searchParams]);
	const Current = await Auth.api.getSession({ headers: await headers() });
	const [Devices, Linked, IsPasswordSet] = await Promise.all([ListSessions(Viewer, Current!.session.id), ListConnections(Viewer), HasPassword(Viewer)]);
	const Find = (Provider: string) => Linked.find((Row) => Row.Provider === Provider)?.Id ?? null;
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Sign-in and security")} Back={{ Href: "/settings", Label: T("Settings") }} />
			{Query.email && (Query.error ? <Notice Tone="danger" className="mb-6">{T("That link no longer works. Your email stays the same.")}</Notice> : <Notice Tone="brand" className="mb-6">{T("Your email is now {email}.", { email: Viewer.Email })}</Notice>)}
			<Section Title={T("Email")} Text={T("Only you see it. We use it to sign you in and to reach you.")}><EmailForm Email={Viewer.Email} IsVerified={Viewer.EmailVerified} HasPassword={IsPasswordSet} /></Section>
			<Section Title={T("Password")} Text={IsPasswordSet ? T("Changing it signs you out on all other devices.") : T("You have no password yet. With one, you can also sign in by email.")}><PasswordForm HasPassword={IsPasswordSet} /></Section>
			<Section Title={T("Connected accounts")}><Connections HasPassword={IsPasswordSet} Items={[{ Provider: "google", Id: Find("google"), IsAvailable: Boolean(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET) }, { Provider: "apple", Id: Find("apple"), IsAvailable: Boolean(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET) }]} /></Section>
			<Section Title={T("Where you are signed in")} Text={T("If you do not recognize a device, sign it out and change your password.")}><DeviceList Devices={Devices.map(({ Id, System, Browser, IsPhone, IsCurrent, UpdatedAt }) => ({ Id, System, Browser, IsPhone, IsCurrent, UpdatedAt }))} /></Section>
		</div>
	);
}
