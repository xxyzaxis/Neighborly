import { CalendarPlus, CircleHelp, ImagePlus } from "lucide-react";
import Link from "next/link";

import { GetT } from "@/server/i18n";
import { Avatar } from "@/ui/display";

export async function QuickCompose(Props: { Person: { Name: string; Image: string | null }; Community: { Id: string; Name: string } | null; className?: string }) {
	const T = await GetT();
	const HrefOf = (Path: string, Values: Record<string, string> = {}) => {
		const Query = new URLSearchParams({ ...Values, ...(Props.Community ? { community: Props.Community.Id } : {}) }).toString();
		return Query ? `${Path}?${Query}` : Path;
	};
	const Extra = "size-[min(2.5rem,13vw)] items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink pointer-coarse:size-[min(2.75rem,13vw)]";
	return (
		<div className={`flex items-center gap-2 rounded-lg border border-line bg-surface p-2 pl-3 ${Props.className ?? ""}`}>
			<Avatar Name={Props.Person.Name} Image={Props.Person.Image} Size="sm" className="max-sm:size-[min(2rem,9vw)]!" />
			<Link href={HrefOf("/create")} className="flex min-h-10 min-w-0 flex-1 items-center rounded-md px-2 text-muted hover:text-ink pointer-coarse:min-h-11"><span className="line-clamp-2">{Props.Community ? T("Share something with {name}", { name: Props.Community.Name }) : T("Share something with your neighbors")}</span></Link>
			<Link href={HrefOf("/create", { photos: "1" })} aria-label={T("Post with photos")} title={T("Post with photos")} className={`flex ${Extra}`}><ImagePlus className="size-5" aria-hidden /></Link>
			<Link href={HrefOf("/create", { kind: "question" })} aria-label={T("Ask a question")} title={T("Ask a question")} className={`flex ${Extra}`}><CircleHelp className="size-5" aria-hidden /></Link>
			<Link href={HrefOf("/events/new")} aria-label={T("Plan an event")} title={T("Plan an event")} className={`hidden sm:flex ${Extra}`}><CalendarPlus className="size-5" aria-hidden /></Link>
		</div>
	);
}
