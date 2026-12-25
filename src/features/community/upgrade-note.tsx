import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";

export async function UpgradeNote(Props: { Slug: string; Title: string; Text: string }) {
	const T = await GetT();
	return (
		<div data-purchase className="my-5 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-sunken px-5 py-4">
			<div className="max-w-prose"><h2 className="text-base">{Props.Title}</h2><p className="mt-0.5 text-sm text-muted">{Props.Text}</p></div>
			<LinkButton href={`/c/${Props.Slug}/manage/billing`}>{T("See plans")}</LinkButton>
		</div>
	);
}
