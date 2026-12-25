"use client";

import { ChevronRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import type { ListLeftBehind } from "@/server/services/saved";
import { IconButton } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Ago } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { RemoveComment, RemovePost } from "./actions";
import { LangOf } from "./text";

type Left = Awaited<ReturnType<typeof ListLeftBehind>>;

export function LeftBehind(Props: Left) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [Chosen, SetChosen] = useState<{ Kind: "post" | "comment"; Id: string } | null>(null);
	const Row = (Id: string, Text: string, Where: string, At: Date, Href: string | null, Delete: (() => void) | null) => {
		const Content = <><span lang={LangOf(Text, T.Language)} className="line-clamp-2 leading-snug font-medium wrap-anywhere">{Text}</span><span className="mt-0.5 block truncate text-sm text-muted">{Where} · <Ago Value={At} Language={T.Language} /></span></>;
		return (
			<li key={Id} className="flex items-center gap-2">
				{Href ? <Link href={Href} className="min-w-0 flex-1 py-3 hover:underline">{Content}</Link> : <div className="min-w-0 flex-1 py-3">{Content}</div>}
				{Delete ? <IconButton Label={T("Delete: {title}", { title: Text.slice(0, 60) })} onClick={Delete}><Trash2 /></IconButton> : <ChevronRight className="mr-2 size-4 text-muted" aria-hidden />}
			</li>
		);
	};
	const Group = (Title: string, Rows: ReactNode) => <section><h2 className="border-b border-line pb-2 text-lg">{Title}</h2><ul className="divide-y divide-line">{Rows}</ul></section>;
	return (
		<div className="space-y-9">
			{Props.Posts.length > 0 && Group(T("Posts"), Props.Posts.map((Item) => Row(Item.Id, Item.Title || Item.Body || T("Post"), Item.CommunityName, Item.At, Item.Href, Item.IsLinked ? null : () => SetChosen({ Kind: "post", Id: Item.Id }))))}
			{Props.Comments.length > 0 && Group(T("Comments"), Props.Comments.map((Item) => Row(Item.Id, Item.Body, Item.CommunityName, Item.At, null, () => SetChosen({ Kind: "comment", Id: Item.Id }))))}
			<ConfirmDialog IsDangerous IsOpen={Chosen !== null} OnClose={() => SetChosen(null)} Title={T("Delete it?")} Description={T("It disappears for everyone in the community.")} ConfirmLabel={T("Delete")} OnConfirm={async () => {
				const Outcome = await Run(() => (Chosen!.Kind === "post" ? RemovePost(Chosen!.Id) : RemoveComment(Chosen!.Id, true)), { Success: T("Deleted") });
				if (Outcome.Ok) Router.refresh();
			}} />
		</div>
	);
}
