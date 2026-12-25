"use client";

import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Ago } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { LoadMorePosts } from "./actions";

type Row = { Id: string; Category: PostCategory; Title: string; Body: string; CommunityName: string; CommentCount: number; PublishAt: Date };

export function PersonPosts(Props: { PersonId: string; Rows: Row[]; HasMore: boolean }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [More, SetMore] = useState<Row[]>([]);
	const [HasMore, SetHasMore] = useState(Props.HasMore);
	const Rows = [...Props.Rows, ...More];
	const Load = async () => {
		const Outcome = await Run(() => LoadMorePosts(Props.PersonId, Rows.at(-1)!.PublishAt.toISOString()));
		if (!Outcome.Ok) return;
		SetMore([...More, ...Outcome.Data.Rows]);
		SetHasMore(Outcome.Data.HasMore);
	};
	return (
		<>
			<ul className="divide-y divide-line">
				{Rows.map((Item) => (
					<li key={Item.Id}>
						<Link href={`/p/${Item.Id}`} className="group block py-4">
							<p className="text-sm text-muted">{T(PostCategories[Item.Category])} · {Item.CommunityName} · <Ago Value={Item.PublishAt} Language={T.Language} /></p>
							{Item.Title && <h3 lang={LangOf(Item.Title, T.Language)} className="mt-1 text-base group-hover:underline group-hover:underline-offset-2">{Item.Title}</h3>}
							{Item.Body && <p lang={LangOf(Item.Body, T.Language)} className={`line-clamp-3 whitespace-pre-line wrap-anywhere ${Item.Title ? "text-muted" : "mt-1"}`}>{Item.Body}</p>}
							{Item.CommentCount > 0 && <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted"><MessageSquare className="size-3.5" aria-hidden />{T.Count(Item.CommentCount, "{n} comment", "{n} comments")}</p>}
						</Link>
					</li>
				))}
			</ul>
			{HasMore && <Button className="mt-3" IsLoading={IsWorking} onClick={Load}>{T("Show more")}</Button>}
		</>
	);
}
