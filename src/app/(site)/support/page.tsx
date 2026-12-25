import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SupportForm } from "@/features/account/settings";
import { PageMeta } from "@/features/site/metadata";
import { Onward, PageIntro, Wide } from "@/features/site/parts";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Support"), T("Write to Neighborly support. A person reads every message."), "/support");
}

export default async function SupportPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [T, Viewer, Query] = await Promise.all([GetT(), GetViewer(), Props.searchParams]);
	const Topic = typeof Query.topic === "string" ? Query.topic : undefined;
	if (Viewer?.OnboardedAt && !Topic) redirect("/settings/support");
	return (
		<>
			<PageIntro Title={T("Write to us")} Text={Env.SMTP_URL ? T("A person reads every message and replies by email.") : T("A person reads every message.")} />
			<Wide className="grid gap-x-12 gap-y-12 pb-10 lg:grid-cols-12">
				<div className="site-form lg:col-span-7"><SupportForm HasEmail={Viewer !== null} Topic={Topic} /></div>
				<aside className="space-y-7 lg:col-span-5">
					{[
						[T("In danger?"), T("Call 112. We are not an emergency service and cannot send help."), null, null],
						...(Env.SMTP_URL ? [[T("Cannot sign in?"), T("Most often a new password solves it."), "/forgot", T("Reset your password")]] : []),
						[T("Illegal content?"), T("Use Report next to the post. Without an account, describe it here, say where it is and why it is illegal, and choose the topic Safety or a report."), "/guidelines", T("Community guidelines")],
						[T("A quick answer?"), T("Joining, privacy, money, and polls are covered."), "/faq", T("Questions and answers")],
					].map(([Title, Text, Href, Label]) => <div key={Title} className="border-t-[3px] border-ink pt-4"><h2 className="text-[1.375rem]!">{Title}</h2><p className="mt-1 max-w-prose text-muted">{Text}</p>{Href && <Onward Href={Href}>{Label}</Onward>}</div>)}
				</aside>
			</Wide>
		</>
	);
}
