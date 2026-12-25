import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageMeta } from "@/features/site/metadata";
import { PageIntro, Wide } from "@/features/site/parts";
import { DemoPeople } from "@/lib/demo";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return { ...PageMeta(T("Try Neighborly"), T("Pick a person and look around a made-up neighborhood. No account needed."), "/demo"), robots: { index: false } };
}

export default async function DemoPage() {
	if (!Env.PUBLIC_DEMO) notFound();
	const T = await GetT();
	return (
		<>
			<PageIntro Title={T("Who do you want to be?")} Text={T("Pick a person and look around. You get your own copy of a made-up neighborhood, so you can post, reply, and change anything. Nobody else sees it unless you share it.")} />
			<Wide className="pb-20">
				<form action="/demo/enter" method="post" data-demo={T("Preparing your copy. This takes a few seconds.")}>
					<input type="hidden" name="language" value={T.Language} />
					<ul className="border-t-[5px] border-ink">
						{DemoPeople.map((Person) => (
							<li key={Person.Key} className="border-b border-line">
								<button type="submit" name="person" value={Person.Key} className="group grid w-full items-center gap-x-8 gap-y-1 py-5 text-left hover:bg-hover sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:px-3">
									<span><span className="block text-lg font-semibold">{T(Person.Role)}</span><span className="block text-sm text-muted">{Person.Name}</span></span>
									<span className="text-muted">{T(Person.Text)}</span>
									<ArrowRight className="size-5 text-brand-ink max-sm:hidden" aria-hidden />
								</button>
							</li>
						))}
					</ul>
					<p role="status" className="mt-6 font-medium" />
				</form>
				<p className="mt-2 max-w-prose text-sm text-muted">{T("The people, places, and businesses are invented. Please do not enter real personal details. Your copy is deleted 24 hours after you last use it. It uses two necessary cookies and no tracking.")}</p>
			</Wide>
		</>
	);
}
