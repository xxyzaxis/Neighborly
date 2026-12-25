import { Plus } from "lucide-react";
import type { Metadata } from "next";

import { BuildFaq } from "@/features/site/faq";
import { JsonLd } from "@/features/site/json-ld";
import { PageMeta } from "@/features/site/metadata";
import { Onward, PageIntro, Wide } from "@/features/site/parts";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	const T = await GetT();
	return PageMeta(T("Questions and answers"), T("Short answers about joining, privacy, running a community, and safety."), "/faq");
}

export default async function FaqPage() {
	const T = await GetT();
	const Groups = BuildFaq(T);
	return (
		<>
			<JsonLd Data={{ "@type": "FAQPage", mainEntity: Groups.flatMap((Group) => Group.Items).map(([Question, Answer]) => ({ "@type": "Question", name: Question, acceptedAnswer: { "@type": "Answer", text: Answer } })) }} />
			<PageIntro Title={T("Questions and answers")} Text={T("Short answers. If yours is missing, write to us.")}><Onward Href="/support">{T("Write to us")}</Onward></PageIntro>
			<Wide className="pb-20">
				{Groups.map((Group) => (
					<section key={Group.Title} className="grid gap-x-12 gap-y-2 border-t border-line py-10 lg:grid-cols-12">
						<h2 className="text-xl tracking-tight lg:col-span-4">{Group.Title}</h2>
						<div className="divide-y divide-line lg:col-span-8">
							{Group.Items.map(([Question, Answer]) => (
								<details key={Question} className="group">
									<summary className="flex min-h-14 list-none items-center justify-between gap-4 py-3 text-base font-medium [&::-webkit-details-marker]:hidden">{Question}<Plus className="size-[18px] shrink-0 text-muted transition-transform group-open:rotate-45" aria-hidden /></summary>
									<p className="max-w-prose pb-5 text-base text-muted">{Answer}</p>
								</details>
							))}
						</div>
					</section>
				))}
			</Wide>
		</>
	);
}
