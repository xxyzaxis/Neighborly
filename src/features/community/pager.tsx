import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";

export async function Pager(Props: { Path: string; Search: Record<string, string | string[] | undefined>; Page: number; HasMore: boolean }) {
	const T = await GetT();
	if (Props.Page === 0 && !Props.HasMore) return null;
	const Href = (Page: number) => {
		const Query = new URLSearchParams(Object.entries(Props.Search).flatMap(([Key, Value]) => (typeof Value === "string" && Key !== "page" ? [[Key, Value]] : [])));
		if (Page > 0) Query.set("page", String(Page));
		return `${Props.Path}?${Query}`;
	};
	return <nav aria-label={T("Pages")} className="mt-5 flex justify-between">{Props.Page > 0 ? <LinkButton href={Href(Props.Page - 1)}>{T("Previous")}</LinkButton> : <span />}{Props.HasMore && <LinkButton href={Href(Props.Page + 1)}>{T("Next")}</LinkButton>}</nav>;
}
