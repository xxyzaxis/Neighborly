import { GetT } from "@/server/i18n";
import { Notice } from "@/ui/display";
import { FormatDate } from "@/ui/time";

import type { LegalPart } from "./legal";
import { PageIntro, Wide } from "./parts";

function Marked(Props: { Text: string }) {
	return <>{Props.Text.split(/(\[[^\]]+\])/).map((Part, Position) => (Part.startsWith("[") ? <mark key={Position} className="rounded-sm bg-amber-soft px-1 text-amber">{Part}</mark> : Part))}</>;
}

export async function LegalPage(Props: { Title: string; Text: string; Parts: LegalPart[]; IsDraft?: boolean }) {
	const T = await GetT();
	return (
		<>
			<PageIntro Title={Props.Title} Text={Props.Text} />
			<Wide className="grid gap-x-12 gap-y-8 pb-20 lg:grid-cols-12">
				<nav aria-label={T("On this page")} className="lg:col-span-4">
					<div className="lg:sticky lg:top-24">
						<h2 className="text-sm font-medium text-muted">{T("On this page")}</h2>
						<ol className="mt-1 columns-1 sm:columns-2 lg:columns-1">{Props.Parts.map((Part) => <li key={Part.Id}><a href={`#${Part.Id}`} className="inline-flex min-h-8 items-center text-muted hover:text-ink hover:underline pointer-coarse:min-h-11">{Part.Title}</a></li>)}</ol>
						{Props.IsDraft && <p className="mt-4 text-sm text-muted">{T("Version of {date}", { date: FormatDate(new Date("2026-12-25T12:00:00Z"), T.Language, { dateStyle: "long" }) })}</p>}
					</div>
				</nav>
				<div className="lg:col-span-8">
					{Props.IsDraft && <Notice Tone="amber" className="mb-8" Title={T("Draft")}>{T("A lawyer has not reviewed this text yet. Details in brackets will be filled in before launch.")}</Notice>}
					{Props.Parts.map((Part) => (
						<section key={Part.Id} id={Part.Id} className="scroll-mt-24 border-t border-line py-7 first-of-type:border-0 first-of-type:pt-0">
							<h2 className="text-xl tracking-tight">{Part.Title}</h2>
							<div className="mt-2.5 max-w-prose space-y-3 text-base">{Part.Body.map((Item, Position) => (Array.isArray(Item) ? <ul key={Position} className="list-disc space-y-2 pl-5 marker:text-line-strong">{Item.map((Line) => <li key={Line}><Marked Text={Line} /></li>)}</ul> : <p key={Position}><Marked Text={Item} /></p>))}</div>
						</section>
					))}
				</div>
			</Wide>
		</>
	);
}
