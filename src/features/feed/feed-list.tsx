"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { useAction } from "@/ui/toast";

import { LoadFeed } from "./actions";
import type { CommunityOption } from "./dialogs";
import { PostCard } from "./post-card";
import type { FeedMode, PostView } from "./types";

export function FeedList(Props: { Initial: { Items: PostView[]; Next: string | null }; Query: { CommunityId: string | null; Mode: FeedMode; Category: PostView["Category"] | null }; SkipIds: string[]; Communities: CommunityOption[]; HasCommunity: boolean; Sponsored?: ReactNode; Around?: ReactNode; Ending?: ReactNode }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [Items, SetItems] = useState(Props.Initial.Items);
	const [Next, SetNext] = useState(Props.Initial.Next);
	const [GoneIds, SetGoneIds] = useState<string[]>([]);
	const [GoneAuthors, SetGoneAuthors] = useState<string[]>([]);
	useEffect(() => {
		SetItems(Props.Initial.Items);
		SetNext(Props.Initial.Next);
	}, [Props.Initial]);
	const Shown = Items.filter((Item) => !GoneIds.includes(Item.Id) && !(Item.Author && GoneAuthors.includes(Item.Author.Id)));
	const More = async () => {
		const Outcome = await Run(() => LoadFeed({ ...Props.Query, Cursor: Next }, Props.SkipIds));
		if (!Outcome.Ok) return;
		SetItems([...Items, ...Outcome.Data.Items.filter((Item) => !Items.some((Known) => Known.Id === Item.Id))]);
		SetNext(Outcome.Data.Next);
	};
	return (
		<>
			<div className="divide-y divide-line">
				{Shown.map((Item, Position) => (
					<Fragment key={Item.Id}>
						{Position === 2 && Props.Around}
						{Position === 5 && Props.Sponsored && <div className="py-5 empty:hidden">{Props.Sponsored}</div>}
						<PostCard
							Post={Item}
							Communities={Props.Communities}
							HasCommunity={Props.HasCommunity}
							OnGone={(Post) => SetGoneIds((Ids) => [...Ids, Post.Id])}
							OnBack={(Post) => {
								SetGoneIds((Ids) => Ids.filter((Id) => Id !== Post.Id));
								SetGoneAuthors((Ids) => Ids.filter((Id) => Id !== Post.Author?.Id));
							}}
							OnAuthorGone={(Id) => SetGoneAuthors((Ids) => [...Ids, Id])}
						/>
					</Fragment>
				))}
			</div>
			{Shown.length <= 2 && Props.Around}
			{Next ? (
				<div className="border-t border-line py-5"><Button className="w-full" IsLoading={IsWorking} onClick={More}>{T("Show more")}</Button></div>
			) : Shown.length > 0 ? <p className="border-t border-line py-6 text-center text-sm text-muted">{Props.Ending ?? T("You are up to date.")}</p> : null}
		</>
	);
}
