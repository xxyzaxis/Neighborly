"use client";

import { useEffect, useState } from "react";

import { CountPeople, CountPostCopies } from "@/features/feed/actions";
import type { PostView } from "@/features/feed/types";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Skeleton } from "@/ui/display";
import { Checkbox } from "@/ui/form";

export function DeleteNotice(Props: { Post: PostView; IsOpen: boolean; OnClose: () => void; OnConfirm: (IsEverywhere: boolean) => Promise<void> }) {
	const T = useT();
	const { Post } = Props;
	const [Found, SetFound] = useState<{ People: number | null; Copies: number } | null>(null);
	const [IsEverywhere, SetIsEverywhere] = useState(false);
	const [IsWorking, SetIsWorking] = useState(false);
	useEffect(() => {
		if (!Props.IsOpen) return;
		let IsCurrent = true;
		void Promise.all([CountPeople(Post.Community.Id, Post.Entrance), CountPostCopies(Post.Id)]).catch(() => []).then(([People, Copies]) => {
			if (IsCurrent) SetFound({ People: People?.Ok ? People.Data : null, Copies: Copies?.Ok ? Copies.Data : 0 });
		});
		return () => {
			IsCurrent = false;
		};
	}, [Props.IsOpen, Post.Community.Id, Post.Entrance, Post.Id]);
	const Confirm = async () => {
		SetIsWorking(true);
		await Props.OnConfirm(IsEverywhere);
		SetIsWorking(false);
		Props.OnClose();
	};
	return (
		<Dialog Size="sm" IsOpen={Props.IsOpen} OnClose={Props.OnClose} Title={T("Delete this announcement?")} Footer={<><Button onClick={Props.OnClose}>{T("Cancel")}</Button><Button Kind="danger" IsLoading={IsWorking} disabled={!Found} onClick={Confirm}>{T("Delete")}</Button></>}>
			<p className="font-medium wrap-anywhere">{Post.Title || Post.Body.slice(0, 120)}</p>
			{!Found ? <Skeleton className="mt-3 h-12" /> : (
				<div className="mt-2 space-y-3 text-muted">
					<p>{Post.IsScheduled ? T("It will not be published.") : <>{Found.People !== null && `${T.Count(Found.People, "{n} person got it.", "{n} people got it.")} `}{T("It disappears for everyone, with its documents and the numbers of who read and confirmed it. Nobody is told. If the information has changed, correct it instead.")}</>}</p>
					<p>{T("You can restore it for 30 days under Announcements. The activity log keeps its title.")}</p>
					{Found.Copies > 0 && <Checkbox Label={T.Count(Found.Copies, "Also delete it in {n} other community where it was sent", "Also delete it in {n} other communities where it was sent")} checked={IsEverywhere} onChange={(Event) => SetIsEverywhere(Event.target.checked)} />}
				</div>
			)}
		</Dialog>
	);
}
