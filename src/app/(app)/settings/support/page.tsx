import type { Metadata } from "next";
import Link from "next/link";

import { SupportTopics } from "@/features/account/labels";
import { Section, SupportForm } from "@/features/account/settings";
import { GetT } from "@/server/i18n";
import { ListMyTickets } from "@/server/services/support";
import { RequirePageViewer } from "@/server/session";
import { Badge, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Help and support") };
}

export default async function SupportSettingsPage() {
	const [Viewer, T] = await Promise.all([RequirePageViewer(), GetT()]);
	const Tickets = await ListMyTickets(Viewer);
	return (
		<div className="max-w-2xl">
			<PageHeader Title={T("Help and support")} Description={<>{T("Many answers are in the")} <Link href="/faq" className="font-medium text-brand-ink underline underline-offset-2">{T("questions and answers")}</Link>.</>} Back={{ Href: "/settings", Label: T("Settings") }} />
			<Section Title={T("Write to us")} Text={T("For something in your community, its administrators are usually faster.")}><SupportForm HasEmail /></Section>
			{Tickets.length > 0 && (
				<Section Title={T("Your messages")}>
					<ul className="divide-y divide-line border-y border-line">
						{Tickets.map((Item) => (
							<li key={Item.Id}>
								<details className="group">
									<summary className="flex min-h-14 list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
										<span className="min-w-0 flex-1"><span className="block truncate font-medium">{T(SupportTopics[Item.Topic as keyof typeof SupportTopics] ?? "Something else")}</span><span className="block truncate text-sm text-muted">{FormatDate(Item.CreatedAt, T.Language)} · {Item.Body}</span></span>
										{Item.Reply ? <Badge Tone="brand">{T("Answered")}</Badge> : Item.Status === "closed" ? <Badge>{T("Closed")}</Badge> : <Badge Tone="amber">{T("Waiting")}</Badge>}
									</summary>
									<div className="space-y-4 pb-5"><p className="whitespace-pre-line wrap-anywhere">{Item.Body}</p>{Item.Reply && <div className="rounded-lg bg-brand-soft px-4 py-3"><p className="text-sm font-medium text-brand-ink">{T("Neighborly support")}</p><p className="mt-1 whitespace-pre-line wrap-anywhere">{Item.Reply}</p></div>}</div>
								</details>
							</li>
						))}
					</ul>
				</Section>
			)}
		</div>
	);
}
