import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LoadManaged } from "@/features/community/load";
import { PrintButton } from "@/features/community/print-button";
import { QrCode } from "@/features/community/qr";
import { MakeT } from "@/i18n";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetInvitation } from "@/server/services/invitations";
import { Notice, PageHeader } from "@/ui/display";

type PageProps = { params: Promise<{ Slug: string; Id: string }>; searchParams: Promise<{ language?: string }> };

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Poster") };
}

export default async function PosterPage(Props: PageProps) {
	const [{ Slug, Id }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	const Invitation = await GetInvitation(Viewer, Community.Id, Id).catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	});
	const Chosen = Search.language === "sk" || Search.language === "en" ? Search.language : T.Language;
	const P = MakeT(Chosen);
	const Address = Invitation.Url.replace(/^https?:\/\//, "").replace(/\/[^/]+$/, "");
	return (
		<>
			<style>{`@media print { @page { size: A4 portrait; margin: 0; } html, body { background: #fff !important; } aside, header, nav, footer, [role=status] { display: none !important; } main { min-height: 0 !important; } main, main > div, main > div > div { display: block !important; padding: 0 !important; margin: 0 !important; max-width: none !important; } main .print\\:hidden { display: none !important; } #poster { width: 210mm !important; height: 296mm !important; max-width: none !important; border: 0 !important; border-radius: 0 !important; } }`}</style>
			<div className="print:hidden">
				<PageHeader Title={T("Poster")} Description={T("One A4 page for the entrance, the elevator, or the shop window.")} Back={{ Href: `/c/${Slug}/manage/invitations`, Label: T("Invitations") }} Actions={<PrintButton />} />
				{Invitation.State !== "active" && <Notice Tone="amber" className="mb-4">{T("This invitation no longer works, so do not print it.")}</Notice>}
				<p className="mb-4 flex gap-4 text-sm">{T("Language")}: {(["en", "sk"] as const).map((Item) => <Link key={Item} href={`/c/${Slug}/manage/invitations/${Id}?language=${Item}`} replace scroll={false} aria-current={Chosen === Item ? "true" : undefined} className={Chosen === Item ? "font-semibold" : "text-muted underline underline-offset-2"}>{Item === "en" ? "English" : "Slovenčina"}</Link>)}</p>
			</div>
			<section id="poster" lang={Chosen} data-theme="light" aria-label={T("Poster preview")} className="@container aspect-[210/297] w-full max-w-[560px] overflow-hidden rounded-lg border border-line bg-white text-black [print-color-adjust:exact]">
				<div className="flex h-full flex-col p-[9cqw]">
					<p className="text-[3.1cqw] font-semibold">{P("For the residents of")}</p>
					<h2 className="mt-[1cqw] text-[10.5cqw] leading-[1.02] font-bold tracking-tight wrap-anywhere">{Invitation.Community.Name}</h2>
					<p className="mt-[4cqw] max-w-[66cqw] text-[3.9cqw] leading-snug">{P("Official notices, help between neighbors, things to lend, and get-togethers. In one place, for people who live here.")}</p>
					<div className="mt-auto flex items-end gap-[5cqw]">
						<QrCode Text={Invitation.Url} Label={P("QR code for joining {name}", { name: Invitation.Community.Name })} className="w-[37cqw] shrink-0" />
						<div className="pb-[2cqw]">
							<p className="text-[4.6cqw] leading-tight font-semibold">{P("Scan it with your phone camera")}</p>
							<p className="mt-[3cqw] text-[2.9cqw]">{P("or go to {address} and enter", { address: Address })}</p>
							<p className="mt-[1cqw] font-mono text-[5.6cqw] font-bold tracking-wider">{Invitation.Code}</p>
						</div>
					</div>
					<p className="mt-[7cqw] border-t border-black/25 pt-[3cqw] text-[2.5cqw]">{P("Free to join. Your address and phone number are never shown. Neighborly")}</p>
				</div>
			</section>
		</>
	);
}
