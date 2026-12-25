"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { MoveLoanAction, RequestLoanAction } from "@/app/(app)/market/actions";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { useT } from "@/i18n/client";
import type { Loan, LoanStep } from "@/server/services/loans";
import { Button } from "@/ui/button";
import { Avatar, Badge, MediaUrl } from "@/ui/display";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Field, Input, Textarea } from "@/ui/form";
import { FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { DayToDate } from "./labels";

function useSpan() {
	const T = useT();
	return (From: string, Due: string) => {
		const Format = (Day: string) => FormatDate(DayToDate(Day), T.Language, { weekday: "short", day: "numeric", month: "short" });
		return From === Due ? Format(From) : `${Format(From)} – ${Format(Due)}`;
	};
}

export function LoanRequest(Props: { ListingId: string; Title: string; Today: string; Latest: string; Busy: { From: string; Due: string; IsOut: boolean }[] }) {
	const T = useT();
	const Router = useRouter();
	const Span = useSpan();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [From, SetFrom] = useState(Props.Today);
	const [Due, SetDue] = useState(Props.Today);
	const Clash = Props.Busy.find((Range) => Range.From <= Due && Range.Due >= From);
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		if (IsWorking) return;
		const Message = String(new FormData(Event.currentTarget).get("Message") ?? "");
		const Outcome = await Run(() => RequestLoanAction(Props.ListingId, { FromDate: From, DueDate: Due, Message }), { Success: T("Request sent. We will tell you when the owner answers."), IsInline: true });
		if (!Outcome.Ok) return;
		SetIsOpen(false);
		Router.refresh();
	};
	return (
		<>
			<Button Kind="primary" className="w-full" onClick={() => SetIsOpen(true)}>{T("Ask to borrow")}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Borrow {title}", { title: Props.Title })} Description={T("The owner decides. Agree on the handover in messages.")}>
				<form onSubmit={Submit} className="space-y-4">
					<div className="grid grid-cols-2 gap-3">
						<Field Label={T("First day")} Error={ErrorFor("FromDate")}><Input type="date" required min={Props.Today} max={Props.Latest} value={From} onChange={(Event) => { SetFrom(Event.target.value); if (Event.target.value > Due) SetDue(Event.target.value); }} /></Field>
						<Field Label={T("Return day")} Error={ErrorFor("DueDate")}><Input type="date" required min={From} value={Due} onChange={(Event) => SetDue(Event.target.value)} /></Field>
					</div>
					{Clash && <p role="status" className="text-sm text-amber">{T("Taken {dates}. Choose other days.", { dates: Span(Clash.From, Clash.Due) })}</p>}
					<Field Label={T("Message")} IsOptional={T("optional")}><Textarea name="Message" maxLength={500} placeholder={T("What you need it for, and when you could pick it up")} /></Field>
					{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
					<div className="flex justify-end gap-2"><Button onClick={() => SetIsOpen(false)}>{T("Cancel")}</Button><Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={Boolean(Clash)}>{T("Send request")}</Button></div>
				</form>
			</Dialog>
		</>
	);
}

export function LoanRow(Props: { Loan: Loan; ViewerId: string; Today: string; HideItem?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const Span = useSpan();
	const { Run, IsWorking } = useAction();
	const [IsCancelling, SetIsCancelling] = useState(false);
	const { Loan } = Props;
	const IsOwner = Loan.LenderId === Props.ViewerId;
	const Person = IsOwner ? { Name: Loan.BorrowerName, Image: Loan.BorrowerImage, Id: Loan.BorrowerId } : { Name: Loan.LenderName, Image: Loan.LenderImage, Id: Loan.LenderId };
	const IsRequest = Loan.Status === "requested";
	const IsOpen = IsRequest || Loan.Status === "approved" || Loan.Status === "lent";
	const DaysLeft = Math.round((Date.parse(Loan.DueDate) - Date.parse(Props.Today)) / 86_400_000);
	const Move = async (Step: LoanStep, Success: string) => {
		const Outcome = await Run(() => MoveLoanAction(Loan.Id, Step), { Success });
		if (Outcome.Ok) Router.refresh();
	};
	const State =
		Loan.Status === "requested" ? <Badge Tone="sky">{IsOwner ? T("Waiting for you") : T("Waiting for an answer")}</Badge>
		: Loan.Status === "approved" ? <Badge Tone="brand">{T("Agreed")}</Badge>
		: Loan.Status === "lent" ? <Badge Tone={DaysLeft < 0 ? "danger" : DaysLeft < 2 ? "amber" : "brand"}>{DaysLeft < 0 ? T.Count(-DaysLeft, "{n} day late", "{n} days late") : DaysLeft === 0 ? T("Due back today") : T.Count(DaysLeft, "Due back in {n} day", "Due back in {n} days")}</Badge>
		: <Badge>{Loan.Status === "returned" ? T("Returned") : Loan.Status === "declined" ? T("Declined") : T("Cancelled")}</Badge>;
	return (
		<article className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
			{!Props.HideItem && (Loan.CoverId ? <img src={MediaUrl(Loan.CoverId, 160)} alt="" loading="lazy" className="size-14 rounded-md bg-sunken object-cover" /> : <span className="size-14 rounded-md bg-sunken" aria-hidden />)}
			<div className="min-w-0 flex-1 basis-52">
				{!Props.HideItem && <h3 className="text-base font-medium tracking-normal"><Link lang={LangOf(Loan.Title, T.Language)} href={`/market/${Loan.ListingId}`} className="hover:underline hover:underline-offset-2">{Loan.Title}</Link></h3>}
				<p className="flex items-center gap-1.5 text-sm text-muted">
					<Avatar Name={Person.Name} Image={Person.Image} Size="xs" className="mr-0.5" />
					{IsOwner ? <>{T("You")}<ArrowRight className="size-3.5" aria-label={T("lend to")} /><Link href={`/u/${Person.Id}`} className="truncate font-medium text-ink hover:underline">{Person.Name}</Link></> : <><Link href={`/u/${Person.Id}`} className="truncate font-medium text-ink hover:underline">{Person.Name}</Link><ArrowRight className="size-3.5" aria-label={T("lends to")} />{T("You")}</>}
				</p>
				<p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><span className="tabular-nums">{Span(Loan.FromDate, Loan.DueDate)}</span>{State}</p>
				{Loan.Message && IsOpen && <p lang={LangOf(Loan.Message, T.Language)} className="mt-2 border-l-2 border-line pl-3 text-sm break-words whitespace-pre-line text-muted">{Loan.Message}</p>}
			</div>
			<div className="flex flex-wrap gap-2">
				{IsOwner && Loan.Status === "requested" && <><Button Size="sm" Kind="primary" disabled={IsWorking} onClick={() => Move("approve", T("Agreed. We told {name}.", { name: Person.Name }))}>{T("Approve")}</Button><Button Size="sm" disabled={IsWorking} onClick={() => Move("decline", T("Declined. We told {name}.", { name: Person.Name }))}>{T("Decline")}</Button></>}
				{IsOwner && Loan.Status === "approved" && <Button Size="sm" Kind="primary" disabled={IsWorking} onClick={() => Move("lend", T("Marked as handed over."))}>{T("Handed over")}</Button>}
				{IsOwner && Loan.Status === "lent" && <Button Size="sm" Kind="primary" disabled={IsWorking} onClick={() => Move("return", T("Marked as returned."))}>{T("It is back")}</Button>}
				{IsOpen && (IsOwner || !Props.HideItem) && <ContactButton Size="sm" UserId={Person.Id} Context={{ ListingId: Loan.ListingId }} Label={T("Message {name}", { name: Person.Name.split(" ")[0]! })} />}
				{(Loan.Status === "approved" || (!IsOwner && Loan.Status === "requested")) && <Button Size="sm" Kind="ghost" disabled={IsWorking} onClick={() => SetIsCancelling(true)}>{IsRequest ? T("Withdraw") : T("Cancel")}</Button>}
			</div>
			<ConfirmDialog
				IsOpen={IsCancelling}
				OnClose={() => SetIsCancelling(false)}
				Title={IsRequest ? T("Withdraw this request?") : T("Cancel this loan?")}
				Description={T("We will tell {name}. The days become free for others.", { name: Person.Name })}
				ConfirmLabel={IsRequest ? T("Withdraw request") : T("Cancel the loan")}
				CancelLabel={T("Keep it")}
				IsDangerous
				OnConfirm={() => Move("cancel", IsRequest ? T("Request withdrawn.") : T("Loan cancelled."))}
			/>
		</article>
	);
}
