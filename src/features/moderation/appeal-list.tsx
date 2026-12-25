"use client";

import { useState } from "react";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import type { AppealItem } from "@/server/services/appeals";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Avatar, Badge } from "@/ui/display";
import { Field, Textarea } from "@/ui/form";
import { Ago, FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { SettleAppeal } from "./actions";
import { ActionLabel } from "./labels";

export function AppealList(Props: { Appeals: AppealItem[]; HasCommunity?: boolean }) {
	return <ul className="divide-y divide-line">{Props.Appeals.map((Item) => <AppealRow key={Item.Id} Item={Item} HasCommunity={Props.HasCommunity} />)}</ul>;
}

function AppealRow(Props: { Item: AppealItem; HasCommunity?: boolean }) {
	const T = useT();
	const { Item } = Props;
	const { Run, IsWorking, Failure } = useAction();
	const [Open, SetOpen] = useState<"upheld" | "overturned" | null>(null);
	const [Text, SetText] = useState("");
	return (
		<li className="py-5">
			<div className="flex items-center gap-3">
				<Avatar Name={Item.Person.Name} Image={Item.Person.Image} Size="sm" />
				<p className="min-w-0 text-sm"><span className="font-medium">{Item.Person.Name}</span> <span className="text-muted">· <Ago Value={Item.CreatedAt} Language={T.Language} />{Props.HasCommunity && Item.Community && ` · ${Item.Community.Name}`}</span></p>
				{Item.Status !== "open" && <Badge Tone={Item.Status === "overturned" ? "brand" : "neutral"}>{Item.Status === "overturned" ? T("Reversed") : T("Decision kept")}</Badge>}
			</div>
			<div className="mt-3 grid gap-5 lg:grid-cols-2">
				<div><h3 className="text-sm text-muted">{T("The decision")}</h3><p className="mt-0.5"><span className="font-medium">{ActionLabel(T, Item.Action.Kind)}</span>, {FormatDate(Item.Action.CreatedAt, T.Language)}</p><p lang={LangOf(Item.Action.Reason, T.Language)} className="mt-1 whitespace-pre-line wrap-anywhere">{Item.Action.Reason}</p>{Item.Action.Excerpt && <blockquote className="mt-2 border-l-2 border-line-strong/50 pl-3 text-sm wrap-anywhere text-muted">{Item.Action.Excerpt}</blockquote>}</div>
				<div><h3 className="text-sm text-muted">{T("What the person says")}</h3><p lang={LangOf(Item.Body, T.Language)} className="mt-0.5 whitespace-pre-line wrap-anywhere">{Item.Body}</p></div>
			</div>
			{Item.Status !== "open" ? <p className="mt-3 text-sm"><span className="text-muted">{T("The answer")}: </span>{T(Item.Decision)}</p> : Item.IsWithPlatform && !Props.HasCommunity ? <p className="mt-3 text-sm text-muted">{Item.IsEveryoneInvolved ? T("Neighborly decides this appeal, because every administrator here made the decision or reported it.") : T("Neighborly decides this appeal, because nobody else here can. With a second administrator you can decide the next one yourselves.")}</p> : Item.IsOwnReport ? <p className="mt-3 text-sm text-muted">{T("You reported this yourself, so someone else has to decide.")}</p> : Item.IsOwnDecision ? <p className="mt-3 text-sm text-muted">{Props.HasCommunity ? T("This was your decision, so another person from the Neighborly team has to answer. If you have changed your mind, lift the decision and the appeal is settled in favor of the person.") : T("This was your decision, so someone else has to look at the appeal.")}</p> : (
				<div className="mt-4 flex gap-2"><Button Size="sm" onClick={() => SetOpen("overturned")}>{T("Reverse the decision")}</Button><Button Size="sm" onClick={() => SetOpen("upheld")}>{T("Keep the decision")}</Button></div>
			)}
			<Dialog
				IsOpen={Open !== null}
				OnClose={() => SetOpen(null)}
				Title={Open === "overturned" ? T("Reverse the decision") : T("Keep the decision")}
				Description={Open === "overturned" ? T("The content, membership, or right to post comes back right away.") : T("Nothing changes, and the person learns why.")}
				Footer={<><Button onClick={() => SetOpen(null)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
					const Outcome = await Run(() => SettleAppeal(Item.Id, { Outcome: Open!, Decision: Text }), { IsInline: true, Success: T("The person has been told.") });
					if (Outcome.Ok) SetOpen(null);
				}}>{T("Send answer")}</Button></>}
			>
				<Field Label={T("Your answer")} Hint={T("The person receives these words.")} Error={Failure?.Error}><Textarea value={Text} maxLength={1000} onChange={(Event) => SetText(Event.target.value)} /></Field>
			</Dialog>
		</li>
	);
}
