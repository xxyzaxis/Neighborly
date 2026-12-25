"use client";

import { useT } from "@/i18n/client";
import type { ListRevisions } from "@/server/services/posts";
import { Badge } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export function Revisions(Props: { Items: Awaited<ReturnType<typeof ListRevisions>> }) {
	const T = useT();
	const Latest = Props.Items.find((Item) => Item.IsImportant);
	if (Props.Items.length === 0) return null;
	const When = (Value: Date) => FormatDate(Value, T.Language, { dateStyle: "medium", timeStyle: "short" });
	return (
		<details className="rounded-lg border border-line bg-surface px-4 py-1" open={Boolean(Latest)}>
			<summary className="min-h-9 font-medium pointer-coarse:min-h-11">{Latest ? T("Changed on {date}. See what is different.", { date: When(Latest.CreatedAt) }) : T.Count(Props.Items.length, "{n} small correction", "{n} small corrections")}</summary>
			<ol className="divide-y divide-line border-t border-line">
				{Props.Items.map((Item) => (
					<li key={Item.Id} className="py-3">
						<p className="flex flex-wrap items-center gap-2 text-sm text-muted">{When(Item.CreatedAt)}<Badge Tone={Item.IsImportant ? "amber" : "neutral"}>{Item.IsImportant ? T("Important change") : T("Small correction")}</Badge></p>
						{Item.Title !== Item.NextTitle && <Difference Label={T("Headline")} Before={Item.Title} After={Item.NextTitle} />}
						{Item.Body !== Item.NextBody && <Difference Label={T("Text")} Before={Item.Body} After={Item.NextBody} />}
						{Item.Title === Item.NextTitle && Item.Body === Item.NextBody && <p className="mt-1 text-sm">{T("The text stayed the same. The settings, photos, or documents changed.")}</p>}
						{Item.IsImportant && Item.Confirmed !== null && Item.Confirmed > 0 && <p className="mt-1.5 text-sm text-muted">{T.Count(Item.Confirmed, "{n} person had confirmed the earlier version.", "{n} people had confirmed the earlier version.")}</p>}
					</li>
				))}
			</ol>
		</details>
	);
}

function Difference(Props: { Label: string; Before: string; After: string }) {
	const T = useT();
	const Pieces = Compare(Props.Before, Props.After);
	const Show = (Kind: "gone" | "new") => Pieces.filter((Piece) => Piece.Kind === "same" || Piece.Kind === Kind).map((Piece, Position) => (Piece.Kind === "same" ? <span key={Position}>{Piece.Text}</span> : Kind === "gone" ? <del key={Position} className="bg-danger-soft decoration-danger">{Piece.Text}</del> : <ins key={Position} className="bg-brand-soft font-medium no-underline">{Piece.Text}</ins>));
	return (
		<dl className="mt-2 grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[4.5rem_minmax(0,1fr)]">
			<dt className="text-muted">{T("Before")}</dt><dd className="whitespace-pre-line wrap-anywhere"><span className="sr-only">{Props.Label}: </span>{Show("gone")}</dd>
			<dt className="text-muted">{T("Now")}</dt><dd className="whitespace-pre-line wrap-anywhere">{Show("new")}</dd>
		</dl>
	);
}

export function Compare(Before: string, After: string): { Kind: "same" | "gone" | "new"; Text: string }[] {
	const Split = (Text: string) => Text.split(/(?<=\s)(?=\S)/).filter(Boolean);
	const Old = Split(Before);
	const Next = Split(After);
	if (Old.length * Next.length > 1_000_000) return [{ Kind: "gone", Text: Before }, { Kind: "new", Text: After }];
	const Same = (First: number, Second: number) => Old[First]!.trimEnd() === Next[Second]!.trimEnd();
	const Lengths = Array.from({ length: Old.length + 1 }, () => new Uint32Array(Next.length + 1));
	for (let First = Old.length - 1; First >= 0; First--) for (let Second = Next.length - 1; Second >= 0; Second--) Lengths[First]![Second] = Same(First, Second) ? Lengths[First + 1]![Second + 1]! + 1 : Math.max(Lengths[First + 1]![Second]!, Lengths[First]![Second + 1]!);
	const Pieces: { Kind: "same" | "gone" | "new"; Text: string }[] = [];
	const Add = (Kind: "same" | "gone" | "new", Text: string) => {
		if (Pieces.at(-1)?.Kind === Kind) Pieces.at(-1)!.Text += Text;
		else Pieces.push({ Kind, Text });
	};
	let [First, Second] = [0, 0];
	while (First < Old.length || Second < Next.length) {
		if (First < Old.length && Second < Next.length && Same(First, Second)) {
			Add("same", Next[Second]!);
			First++;
			Second++;
		} else if (Second >= Next.length || (First < Old.length && Lengths[First + 1]![Second]! >= Lengths[First]![Second + 1]!)) Add("gone", Old[First++]!);
		else Add("new", Next[Second++]!);
	}
	return Pieces;
}
