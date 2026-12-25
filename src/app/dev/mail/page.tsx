import { desc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { Cx } from "@/ui/cx";
import { Ago } from "@/ui/time";

export const metadata: Metadata = { title: "Demo mail", robots: { index: false } };

export default async function DemoMailPage(Props: { searchParams: Promise<{ id?: string }> }) {
	if (!Env.DEMO_MODE || !Env.DEMO_MAIL) notFound();
	const [T, Query, Rows] = await Promise.all([GetT(), Props.searchParams, Db.select().from(Tables.EmailOutbox).orderBy(desc(Tables.EmailOutbox.CreatedAt)).limit(60)]);
	const Open = Rows.find((Row) => Row.Id === Query.id) ?? Rows[0];
	return (
		<main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:grid-cols-[300px_minmax(0,1fr)]">
			<header className="md:col-span-2">
				<h1 className="text-2xl">{T("Demo mail")}</h1>
				<p className="mt-1 text-muted">{T("Emails this demo would send. Nothing here reaches a real inbox, and the page exists only in demo mode.")}</p>
			</header>
			{Rows.length === 0 && <p className="text-muted">{T("No emails yet.")}</p>}
			<ul className="max-h-[40dvh] divide-y divide-line overflow-y-auto border-y border-line md:max-h-[75dvh]">
				{Rows.map((Row) => (
					<li key={Row.Id}>
						<Link href={`/dev/mail?id=${Row.Id}`} scroll={false} aria-current={Row.Id === Open?.Id ? "page" : undefined} className={Cx("block px-3 py-2.5 hover:bg-hover", Row.Id === Open?.Id && "bg-sunken")}>
							<span className="block truncate font-medium">{Row.Subject}</span>
							<span className="flex justify-between gap-2 text-sm text-muted"><span className="truncate">{Row.ToAddress}</span><Ago Value={Row.CreatedAt} Language={T.Language} className="shrink-0" /></span>
						</Link>
					</li>
				))}
			</ul>
			{Open && <iframe key={Open.Id} title={Open.Subject} sandbox="allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation" srcDoc={Open.Html.replace(/<body/, `<base target="_top"><body`)} className="h-[75dvh] w-full rounded-lg border border-line bg-surface" />}
		</main>
	);
}
