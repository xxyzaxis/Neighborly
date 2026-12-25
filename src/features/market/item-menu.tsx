"use client";

import { Ellipsis, Flag, Link2, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import { Button } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { Menu, type MenuItem } from "@/ui/menu";
import { InCommunity } from "@/ui/shell/place";
import { useAction, useToast } from "@/ui/toast";

export function ItemMenu(Props: { Person?: { Id: string; Name: string }; PostId: string; CommunityId: string; IsMine: boolean; BackHref: string; EditHref?: string; Delete?: { Work: () => Promise<Result<unknown>>; Label: string; Title: string; Text: string; Done: string } }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run } = useAction();
	const [Open, SetOpen] = useState<"report" | "delete" | null>(null);
	const Items: MenuItem[] = [
		{
			Label: T("Copy link"),
			Icon: <Link2 />,
			OnSelect: () => void navigator.clipboard.writeText(location.origin + location.pathname).then(
				() => ShowToast(T("Link copied. Only members can open it.")),
				() => ShowToast(T("Could not copy the link. Copy it from the address bar."), { Kind: "error" }),
			),
		},
		...(Props.IsMine && Props.EditHref ? [{ Label: T("Edit"), Icon: <Pencil />, Href: Props.EditHref }] : []),
		...(Props.IsMine && Props.Delete ? [{ Label: Props.Delete.Label, Icon: <Trash2 />, IsDangerous: true, OnSelect: () => SetOpen("delete") }] : []),
		...(Props.IsMine ? [] : [{ Label: T("Report"), Icon: <Flag />, OnSelect: () => SetOpen("report") }]),
	];
	return (
		<>
			<InCommunity Id={Props.CommunityId} />
			<Menu Label={T("More actions")} Trigger={<Ellipsis />} Items={Items} />
			<ReportDialog Target={{ PostId: Props.PostId }} CommunityId={Props.CommunityId} Person={Props.Person && { Id: Props.Person.Id, Name: Props.Person.Name }} IsOpen={Open === "report"} OnClose={() => SetOpen(null)} />
			{Props.Delete && (
				<ConfirmDialog
					IsDangerous
					IsOpen={Open === "delete"}
					OnClose={() => SetOpen(null)}
					Title={Props.Delete.Title}
					Description={Props.Delete.Text}
					ConfirmLabel={Props.Delete.Label}
					OnConfirm={async () => {
						const Outcome = await Run(Props.Delete!.Work, { Success: Props.Delete!.Done });
						if (Outcome.Ok) Router.push(Props.BackHref);
					}}
				/>
			)}
		</>
	);
}

export function DeleteButton(Props: { Work: () => Promise<Result<unknown>>; Title: string; Text: string; Done: string; BackHref: string }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button Icon={<Trash2 />} className="w-full" onClick={() => SetIsOpen(true)}>{T("Delete")}</Button>
			<ConfirmDialog IsDangerous IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.Title} Description={Props.Text} ConfirmLabel={T("Delete")} OnConfirm={async () => {
				if ((await Run(Props.Work, { Success: Props.Done })).Ok) Router.push(Props.BackHref);
			}} />
		</>
	);
}
