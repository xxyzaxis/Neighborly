"use client";

import { Check, HandHeart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AcceptAction, CancelAction, CompleteAction, ReopenAction, RespondAction, WithdrawAction } from "@/app/(app)/help/actions";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { useT } from "@/i18n/client";
import type { Result } from "@/server/errors";
import { Button } from "@/ui/button";
import { Avatar, VerifiedMark } from "@/ui/display";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { Ago } from "@/ui/time";
import { useAction } from "@/ui/toast";

function useStep() {
	const Router = useRouter();
	const Action = useAction();
	const Step = async (Work: () => Promise<Result<unknown>>, Success: string, IsInline = false) => {
		const Outcome = await Action.Run(Work, { Success, IsInline });
		if (Outcome.Ok) Router.refresh();
		return Outcome.Ok;
	};
	return { ...Action, Step };
}

export function RespondForm(Props: { Id: string; Name: string; IsOffer: boolean }) {
	const T = useT();
	const { Step, IsWorking, Failure } = useStep();
	const [Message, SetMessage] = useState("");
	const Submit = (Event: FormEvent) => {
		Event.preventDefault();
		if (!IsWorking) void Step(() => RespondAction(Props.Id, Message), T("Sent. {name} will see it right away.", { name: Props.Name }), true);
	};
	return (
		<form onSubmit={Submit} className="rounded-lg border border-line bg-surface p-4 sm:p-5">
			<Field Label={Props.IsOffer ? T("Would this help you?") : T("Can you help?")} Hint={T("Only {name} will read this.", { name: Props.Name })} Error={Failure?.Error}>
				<Textarea required maxLength={1000} value={Message} onChange={(Event) => SetMessage(Event.target.value)} placeholder={Props.IsOffer ? T("Say what you need and when") : T("Say when you are free and how you can help")} />
			</Field>
			<Button type="submit" Kind="primary" Icon={<HandHeart />} IsLoading={IsWorking} disabled={Message.trim().length < 2} className="mt-3">{Props.IsOffer ? T("Yes, please") : T("I can help")}</Button>
		</form>
	);
}

export function MyResponse(Props: { Id: string; Message: string; Name: string; IsHelper: boolean; CanWithdraw: boolean }) {
	const T = useT();
	const { Step } = useStep();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<div className="border-l-2 border-brand pl-4">
			<p className="text-sm font-medium">{T("Your answer")}</p>
			<p lang={LangOf(Props.Message, T.Language)} className="mt-1 break-words whitespace-pre-line text-muted">{Props.Message}</p>
			{Props.CanWithdraw && <Button Kind="ghost" Size="sm" className="mt-1 -ml-3" onClick={() => SetIsOpen(true)}>{Props.IsHelper ? T("I cannot make it") : T("Take it back")}</Button>}
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.IsHelper ? T("Can you not make it?") : T("Take back your answer?")} Description={Props.IsHelper ? T("It happens. We will tell {name}, and others can step in.", { name: Props.Name }) : T("{name} will no longer see it. You can answer again later.", { name: Props.Name })} ConfirmLabel={Props.IsHelper ? T("Tell {name}", { name: Props.Name }) : T("Take it back")} OnConfirm={() => Step(() => WithdrawAction(Props.Id), Props.IsHelper ? T("We told {name}.", { name: Props.Name }) : T("Answer taken back."))} />
		</div>
	);
}

type Response = { Id: string; UserId: string; Name: string; Image: string | null; Message: string; CreatedAt: Date; IsVerified: boolean };

export function ResponseList(Props: { Id: string; Responses: Response[]; CanAccept: boolean; IsOffer: boolean }) {
	const T = useT();
	const { Step, IsWorking } = useStep();
	return (
		<ul className="divide-y divide-line">
			{Props.Responses.map((Response) => (
				<li key={Response.Id} className="flex gap-3 py-4">
					<Avatar Name={Response.Name} Image={Response.Image} />
					<div className="min-w-0 flex-1">
						<p className="flex flex-wrap items-center gap-x-1.5"><Link href={`/u/${Response.UserId}`} className="font-medium hover:underline">{Response.Name}</Link>{Response.IsVerified && <VerifiedMark Label={T("Verified resident")} />}<Ago Value={Response.CreatedAt} Language={T.Language} className="text-sm text-muted" /></p>
						<p lang={LangOf(Response.Message, T.Language)} className="mt-0.5 break-words whitespace-pre-line">{Response.Message}</p>
						{Props.CanAccept && (
							<div className="mt-2.5 flex flex-wrap gap-2">
								<Button Icon={<Check />} disabled={IsWorking} onClick={() => Step(() => AcceptAction(Props.Id, Response.Id), T("Great. Agree on the details with {name}.", { name: Response.Name }))}>{Props.IsOffer ? T("Happy to") : T("Yes, please")}</Button>
								<ContactButton UserId={Response.UserId} Context={{ HelpRequestId: Props.Id }} Label={T("Write first")} Kind="ghost" />
							</div>
						)}
					</div>
				</li>
			))}
		</ul>
	);
}

export function AuthorSteps(Props: { Id: string; HelperName: string | null; HelperId: string | null; HelperImage: string | null; Status: string; IsOffer: boolean }) {
	const T = useT();
	const { Step, IsWorking, Failure } = useStep();
	const [Open, SetOpen] = useState<"done" | "cancel" | "reopen" | null>(null);
	const [Note, SetNote] = useState("");
	if (Props.Status === "cancelled") return <Button IsLoading={IsWorking} onClick={() => Step(() => ReopenAction(Props.Id), T("Open again."))}>{T("Open it again")}</Button>;
	return (
		<>
			{Props.HelperId && Props.HelperName && (
				<div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-brand-soft p-4">
					<Avatar Name={Props.HelperName} Image={Props.HelperImage} Size="lg" />
					<div className="min-w-0 flex-1 basis-44"><p className="font-medium">{Props.IsOffer ? T("You are helping {name}", { name: Props.HelperName }) : T("{name} is helping you", { name: Props.HelperName })}</p><p className="text-sm text-ink/80">{T("Agree on the time and place in messages.")}</p></div>
					<ContactButton UserId={Props.HelperId} Context={{ HelpRequestId: Props.Id }} Label={T("Message {name}", { name: Props.HelperName.split(" ")[0]! })} Kind="secondary" />
				</div>
			)}
			<div className="flex flex-wrap gap-2">
				<Button Kind={Props.HelperId ? "primary" : "secondary"} Icon={<Check />} onClick={() => SetOpen("done")}>{T("It is done")}</Button>
				{Props.HelperId && <Button Kind="ghost" onClick={() => SetOpen("reopen")}>{T("Find someone else")}</Button>}
				<Button Kind="ghost" onClick={() => SetOpen("cancel")}>{Props.IsOffer ? T("Close the offer") : T("I no longer need it")}</Button>
			</div>
			<Dialog
				Size="sm"
				IsOpen={Open === "done"}
				OnClose={() => SetOpen(null)}
				Title={Props.HelperName && !Props.IsOffer ? T("Say thank you to {name}", { name: Props.HelperName }) : T("Mark as done")}
				Footer={<><Button onClick={() => SetOpen(null)}>{T("Not yet")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => { if (await Step(() => CompleteAction(Props.Id, Note), T("Marked as done."), true)) SetOpen(null); }}>{T("It is done")}</Button></>}
			>
				{Props.HelperName ? (
					<Field Label={Props.IsOffer ? T("A closing note") : T("A thank-you note")} IsOptional={T("optional")} Hint={T("Members of the community can read it on the help page.")} Error={Failure?.Error}><Textarea maxLength={400} value={Note} onChange={(Event) => SetNote(Event.target.value)} /></Field>
				) : (
					<p className="text-muted">{Failure?.Error ?? T("Neighbors will see that this is taken care of.")}</p>
				)}
			</Dialog>
			<ConfirmDialog IsOpen={Open === "reopen"} OnClose={() => SetOpen(null)} Title={T("Find someone else?")} Description={T("We will tell {name}, and other neighbors can answer again.", { name: Props.HelperName ?? "" })} ConfirmLabel={T("Open to others")} OnConfirm={() => Step(() => ReopenAction(Props.Id), T("Open to others again."))} />
			<ConfirmDialog IsOpen={Open === "cancel"} OnClose={() => SetOpen(null)} Title={T("Close this?")} Description={T("Everyone who answered will be told, so nobody waits for you.")} ConfirmLabel={T("Close it")} OnConfirm={() => Step(() => CancelAction(Props.Id), T("Closed. We told everyone who answered."))} />
		</>
	);
}
