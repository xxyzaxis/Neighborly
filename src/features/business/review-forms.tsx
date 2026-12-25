"use client";

import { Ellipsis, Flag, PenLine, Reply, Star, Trash2 } from "lucide-react";
import { useState } from "react";

import { ReportDialog } from "@/features/moderation/report-dialog";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { Menu } from "@/ui/menu";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { DeleteReview, ReplyToReview, SaveReview } from "./actions";

type Mine = { Id: string; Rating: number; Body: string; MediaIds: string[] } | null;

export function ReviewButton(Props: { BusinessId: string; Name: string; Mine: Mine }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Rating, SetRating] = useState(Props.Mine?.Rating ?? 0);
	const [Body, SetBody] = useState(Props.Mine?.Body ?? "");
	const [MediaIds, SetMediaIds] = useState(Props.Mine?.MediaIds ?? []);
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const Labels = [T("Poor"), T("Below average"), T("Okay"), T("Good"), T("Excellent")];
	const Send = async () => {
		const Outcome = await Run(() => SaveReview(Props.BusinessId, { Rating, Body, MediaIds }), { Success: Props.Mine ? T("Review updated") : T("Thank you. Your review is published."), IsInline: true });
		if (Outcome.Ok) SetIsOpen(false);
	};
	return (
		<>
			<Button Icon={<PenLine />} onClick={() => SetIsOpen(true)}>{Props.Mine ? T("Edit your review") : T("Write a review")}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Your review of {name}", { name: Props.Name })} Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={Send}>{Props.Mine ? T("Save") : T("Publish review")}</Button></>}>
				<div className="space-y-5">
					<fieldset>
						<legend className="mb-1 text-sm font-medium">{T("Your rating")}</legend>
						<div className="-ml-1.5 flex items-center">
							{Labels.map((Label, Position) => (
								<label key={Label} className="cursor-pointer rounded-md p-1.5 has-focus-visible:outline-2 has-focus-visible:outline-brand">
									<input type="radio" name="rating" className="sr-only" checked={Rating === Position + 1} onChange={() => SetRating(Position + 1)} aria-label={`${T.Count(Position + 1, "{n} star", "{n} stars")}, ${Label}`} />
									<Star aria-hidden className={Cx("size-8", Position < Rating ? "fill-amber text-amber" : "text-line-strong/60")} />
								</label>
							))}
							<span className="ml-2 text-sm text-muted">{Labels[Rating - 1] ?? T("Choose")}</span>
						</div>
						{ErrorFor("Rating") && <p role="alert" className="mt-1 text-sm text-danger">{ErrorFor("Rating")}</p>}
					</fieldset>
					<Field Label={T("What should neighbors know?")} IsOptional={T("optional")} Hint={T("Describe your own experience. Leave out names of staff and private details.")} Error={ErrorFor("Body")}>
						<Textarea rows={5} maxLength={2000} value={Body} onChange={(Event) => SetBody(Event.target.value)} />
					</Field>
					<ImagePicker Label={T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={4} />
					<p className="text-sm text-muted">{T("Your name appears with the review. Businesses cannot remove reviews, and nobody can pay to have one removed.")}</p>
					{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				</div>
			</Dialog>
		</>
	);
}

export function ReviewMenu(Props: { ReviewId: string; IsMine: boolean }) {
	const T = useT();
	const [Open, SetOpen] = useState<"report" | "delete" | null>(null);
	const { Run } = useAction();
	return (
		<>
			<Menu Label={T("Review options")} Trigger={<Ellipsis />} Items={[
				Props.IsMine ? { Label: T("Delete your review"), Icon: <Trash2 />, IsDangerous: true, OnSelect: () => SetOpen("delete") } : { Label: T("Report review"), Icon: <Flag />, OnSelect: () => SetOpen("report") },
			]} />
			<ReportDialog Target={{ ReviewId: Props.ReviewId }} IsOpen={Open === "report"} OnClose={() => SetOpen(null)} />
			<ConfirmDialog IsOpen={Open === "delete"} OnClose={() => SetOpen(null)} Title={T("Delete your review?")} Description={T("The text, photos, and rating are removed. You can write a new one later.")} ConfirmLabel={T("Delete")} IsDangerous OnConfirm={() => Run(() => DeleteReview(Props.ReviewId), { Success: T("Review deleted") })} />
		</>
	);
}

export function ReviewReply(Props: { ReviewId: string; Name: string; CanReply: boolean; Reply: string | null }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Shown, SetShown] = useState(Props.Reply ?? "");
	const [Text, SetText] = useState(Props.Reply ?? "");
	const { Run, IsWorking, Failure } = useAction();
	return (
		<>
			{Shown && (
				<div className="mt-3 ml-4 border-l-2 border-line pl-4">
					<p className="text-sm font-medium">{T("Reply from {name}", { name: Props.Name })}</p>
					<p className="mt-0.5 max-w-prose text-sm whitespace-pre-line">{Shown}</p>
				</div>
			)}
			{Props.CanReply && <Button Size="sm" Kind="ghost" className="mt-2 -ml-3" Icon={Shown ? <PenLine /> : <Reply />} onClick={() => SetIsOpen(true)}>{Shown ? T("Edit your reply") : T("Reply")}</Button>}
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Reply as the business")} Description={T("Everyone can read it. You have one reply per review.")} Footer={<><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => ReplyToReview(Props.ReviewId, Text), { Success: Text.trim() ? T("Reply published") : T("Reply removed"), IsInline: true });
				if (!Outcome.Ok) return;
				SetShown(Text.trim());
				SetIsOpen(false);
			}}>{T("Publish reply")}</Button></>}>
				<Field Label={T("Reply")} Error={Failure?.Error}><Textarea rows={4} maxLength={1000} value={Text} onChange={(Event) => SetText(Event.target.value)} /></Field>
			</Dialog>
		</>
	);
}

export function ReportBusiness(Props: { BusinessId: string }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button Kind="ghost" Size="sm" Icon={<Flag />} onClick={() => SetIsOpen(true)}>{T("Report this listing")}</Button>
			<ReportDialog Target={{ BusinessId: Props.BusinessId }} IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} />
		</>
	);
}
