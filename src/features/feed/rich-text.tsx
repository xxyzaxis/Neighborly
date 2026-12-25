"use client";

import Link from "next/link";

import { Cx } from "@/ui/cx";

import { SplitText } from "./text";
import type { Mention } from "./types";

export function RichText(Props: { Text: string; Mentions?: Mention[]; Lang?: "en" | "sk"; className?: string }) {
	return (
		<p lang={Props.Lang} className={Cx("whitespace-pre-line wrap-anywhere", Props.className)}>
			{SplitText(Props.Text, Props.Mentions ?? []).map((Piece, Position) =>
				Piece.Kind === "text" ? Piece.Text : Piece.Kind === "mention" ? (
					<Link key={Position} href={`/u/${Piece.Id}`} className="font-medium text-brand-ink hover:underline">{Piece.Text}</Link>
				) : (
					<a key={Position} href={Piece.Href} target="_blank" rel="nofollow ugc noopener noreferrer" className="text-brand-ink underline decoration-brand/40 underline-offset-2 hover:decoration-brand">{Piece.Text}</a>
				),
			)}
		</p>
	);
}
