import { Search as SearchIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import type { Translate } from "@/i18n";
import { Button, ButtonClass } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Input } from "@/ui/form";

export function Table(Props: { Label: string; Head: { Label: string; className?: string; IsHidden?: boolean }[]; children: ReactNode }) {
	return (
		<div className="overflow-x-auto">
			<table className="w-full text-sm">
				<caption className="sr-only">{Props.Label}</caption>
				<thead>
					<tr className="border-b border-line text-left text-muted">
						{Props.Head.map((Item) => <th key={Item.Label} scope="col" className={Cx("py-2 pr-4 font-medium whitespace-nowrap last:pr-0", Item.className)}>{Item.IsHidden ? <span className="sr-only">{Item.Label}</span> : Item.Label}</th>)}
					</tr>
				</thead>
				<tbody className="divide-y divide-line [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top [&_td:last-child]:pr-0">{Props.children}</tbody>
			</table>
		</div>
	);
}

export function SearchBar(Props: { T: Translate; Label: string; Value?: string; Keep?: Record<string, string | undefined> }) {
	return (
		<form role="search" className="flex w-full max-w-md gap-2">
			{Object.entries(Props.Keep ?? {}).map(([Name, Value]) => Value && <input key={Name} type="hidden" name={Name} value={Value} />)}
			<Input type="search" name="q" defaultValue={Props.Value} aria-label={Props.Label} placeholder={Props.Label} />
			<Button type="submit" Icon={<SearchIcon />}>{Props.T("Search")}</Button>
		</form>
	);
}

export function Pager(Props: { T: Translate; Path: string; Search: Record<string, string | undefined>; HasMore: boolean }) {
	const Page = Math.max(1, Math.floor(Number(Props.Search.page) || 1));
	const Href = (Target: number) => `${Props.Path}?${new URLSearchParams(Object.entries({ ...Props.Search, page: String(Target) }).filter((Pair): Pair is [string, string] => Boolean(Pair[1])))}`;
	if (Page === 1 && !Props.HasMore) return null;
	return (
		<nav aria-label={Props.T("Pages")} className="mt-4 flex items-center justify-between gap-3">
			{Page > 1 ? <Link href={Href(Page - 1)} className={ButtonClass({ Size: "sm" })}>{Props.T("Newer")}</Link> : <span />}
			<span className="text-sm text-muted">{Props.T("Page {n}", { n: Page })}</span>
			{Props.HasMore ? <Link href={Href(Page + 1)} className={ButtonClass({ Size: "sm" })}>{Props.T("Older")}</Link> : <span />}
		</nav>
	);
}

export function Figures(Props: { Items: { Label: string; Value: string; Note?: ReactNode }[]; className?: string }) {
	return (
		<dl className={Cx("grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-4 sm:grid-cols-4", Props.className)}>
			{Props.Items.map((Item) => (
				<div key={Item.Label} className="min-w-0"><dt className="text-sm text-muted">{Item.Label}</dt><dd className="mt-0.5"><span className="block text-xl font-semibold">{Item.Value}</span>{Item.Note && <span className="block text-sm text-muted">{Item.Note}</span>}</dd></div>
			))}
		</dl>
	);
}

export function Bytes(Value: number, Language: string) {
	const Units = ["B", "kB", "MB", "GB", "TB"];
	const Power = Value > 0 ? Math.min(4, Math.floor(Math.log10(Value) / 3)) : 0;
	return `${(Value / 1000 ** Power).toLocaleString(Language, { maximumFractionDigits: Power > 1 ? 1 : 0 })} ${Units[Power]}`;
}

export function Nothing(Props: { children: ReactNode }) {
	return <p className="border-y border-line py-6 text-muted">{Props.children}</p>;
}
