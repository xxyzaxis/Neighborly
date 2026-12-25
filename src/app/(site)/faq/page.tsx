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
			<Wide>
				{Groups.map((Group) => (
					<section key={Group.Title} className="grid gap-x-12 gap-y-4 border-t-[5px] border-ink pt-5 pb-14 lg:grid-cols-12">
						<h2 className="self-start text-[1.375rem]! lg:sticky lg:top-24 lg:col-span-3">{Group.Title}</h2>
						<div className="divide-y divide-line lg:col-span-9">
							{Group.Items.map(([Question, Answer]) => <details key={Question} className="site-ask"><summary>{Question}<Plus className="size-5" aria-hidden /></summary><p>{Answer}</p></details>)}
						</div>
					</section>
				))}
			</Wide>
		</>
	);
}
