"use client";

import { Check, ExternalLink, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import type { BillingTarget, Interval, PaidPlan } from "@/server/services/billing";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Choices } from "@/ui/form";
import { FormatPrice } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { CancelPlanAction, ChangePlanAction, OpenPortalAction, PreviewChangeAction, ResumePlanAction, StartCheckoutAction } from "./actions";

export type PlanOption = { Key: PaidPlan | "free"; Name: string; Audience: string; MonthCents: number; YearCents: number };
type Current = { Plan: string; Interval: Interval; IsManaged: boolean; IsFailing: boolean } | null;

export function PlanChooser(Props: { Target: BillingTarget; Options: PlanOption[]; Current: Current; PilotPlan?: string; IsOpen: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const [Term, SetTerm] = useState<Interval>(Props.Current?.Interval ?? "month");
	const [Pending, SetPending] = useState<{ Option: PlanOption; IsUpgrade: boolean; DueCents: number } | null>(null);
	const [Active, SetActive] = useState<string | null>(null);
	const Price = (Cents: number) => FormatPrice(Cents, T.Language);

	const Choose = async (Option: PlanOption) => {
		const Wanted = { Plan: Option.Key as PaidPlan, Interval: Term };
		SetActive(Option.Key);
		if (Props.Current?.IsManaged) {
			const Outcome = await Run(() => PreviewChangeAction(Props.Target, Wanted));
			if (Outcome.Ok) SetPending({ Option, ...Outcome.Data });
		} else {
			const Outcome = await Run(() => StartCheckoutAction(Props.Target, Wanted));
			if (Outcome.Ok) window.location.assign(Outcome.Data.Url);
		}
	};

	return (
		<div>
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
				<Choices Label={T("Billing period")} Options={[{ Value: "month", Label: T("Monthly") }, { Value: "year", Label: T("Yearly") }]} Selected={[Term]} OnChange={(Next) => SetTerm(Next[0]!)} />
				<p className="text-sm text-muted">{T("Pay yearly and get two months free. Prices include VAT.")}</p>
			</div>
			<ul className="divide-y divide-line border-b border-line">
				{Props.Options.map((Option) => {
					const IsCurrent = Option.Key === "free" ? !Props.Current && !Props.PilotPlan : Props.Current?.Plan === Option.Key && Props.Current.Interval === Term;
					const Cents = Term === "year" ? Option.YearCents : Option.MonthCents;
					return (
						<li key={Option.Key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_9rem_9.5rem]">
							<div className="min-w-0">
								<h3 className="font-semibold">{Option.Name}</h3>
								<p className="text-sm text-muted">{Option.Audience}</p>
							</div>
							<div className="text-right sm:text-left">
								<p className="text-lg font-semibold">{Price(Cents)}</p>
								<p className="text-sm text-muted">{Cents === 0 ? T("forever") : Term === "year" ? T("per year") : T("per month")}</p>
							</div>
							<div className="col-span-2 flex sm:col-span-1 sm:justify-end">
								{IsCurrent ? (
									<span className="inline-flex h-10 items-center gap-1.5 text-sm font-medium text-brand-ink"><Check className="size-4" aria-hidden />{T("Current plan")}</span>
								) : Option.Key === Props.PilotPlan && !Props.IsOpen ? (
									<span className="inline-flex h-10 items-center gap-1.5 text-sm font-medium text-brand-ink"><Check className="size-4" aria-hidden />{T("Pilot")}</span>
								) : Option.Key !== "free" && Props.IsOpen ? (
									<Button Kind={Props.Current ? "secondary" : Option.Key === "pro" || Props.Options.length === 2 || Props.Options.length === 1 ? "primary" : "secondary"} className="w-full sm:w-auto" disabled={IsWorking || Props.Current?.IsFailing} IsLoading={IsWorking && Active === Option.Key} onClick={() => Choose(Option)}>
										{Props.Current?.Plan === Option.Key ? (Term === "year" ? T("Switch to yearly") : T("Switch to monthly")) : Props.Current ? T("Change to this") : T("Choose")}
									</Button>
								) : null}
							</div>
						</li>
					);
				})}
			</ul>
			<Dialog
				Size="sm"
				IsOpen={Pending !== null}
				OnClose={() => SetPending(null)}
				Title={T("Change to {plan}", { plan: Pending?.Option.Name ?? "" })}
				Footer={
					<>
						<Button onClick={() => SetPending(null)}>{T("Cancel")}</Button>
						<Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
							const Outcome = await Run(() => ChangePlanAction(Props.Target, { Plan: Pending!.Option.Key as PaidPlan, Interval: Term }), { Success: T("Plan change sent. It shows here within a minute.") });
							SetPending(null);
							if (Outcome.Ok) setTimeout(() => Router.refresh(), 3000);
						}}>{T("Confirm change")}</Button>
					</>
				}
			>
				{Pending && (
					<div className="space-y-3">
						<p>{Pending.IsUpgrade ? T("{amount} is charged now. That is the difference for the rest of this period.", { amount: Price(Pending.DueCents) }) : T("The change starts right away. What you already paid is credited to your next invoice.")}</p>
						<p className="text-muted">{Term === "year" ? T("After that you pay {amount} per year.", { amount: Price(Pending.Option.YearCents) }) : T("After that you pay {amount} per month.", { amount: Price(Pending.Option.MonthCents) })}</p>
					</div>
				)}
			</Dialog>
		</div>
	);
}

export function ManageButtons(Props: { Target: BillingTarget; PlanName: string; EndsOn: string; IsEnding: boolean; IsManaged: boolean; IsFailing: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const [IsCancelling, SetIsCancelling] = useState(false);
	const Reload = () => setTimeout(() => Router.refresh(), 3000);
	return (
		<div className="flex flex-wrap gap-2">
			<Button Kind={Props.IsFailing ? "primary" : "secondary"} Icon={<ExternalLink />} IsLoading={IsWorking} onClick={async () => {
				const Outcome = await Run(() => OpenPortalAction(Props.Target));
				if (Outcome.Ok) window.location.assign(Outcome.Data.Url);
			}}>{Props.IsFailing ? T("Update payment method") : T("Payment method and tax details")}</Button>
			{Props.IsManaged && Props.IsEnding && <Button disabled={IsWorking} onClick={async () => {
				const Outcome = await Run(() => ResumePlanAction(Props.Target), { Success: T("Your plan will keep going.") });
				if (Outcome.Ok) Reload();
			}}>{T("Keep the plan")}</Button>}
			{Props.IsManaged && !Props.IsEnding && <Button Kind="ghost" disabled={IsWorking} onClick={() => SetIsCancelling(true)}>{T("Cancel plan")}</Button>}
			<ConfirmDialog
				IsOpen={IsCancelling}
				OnClose={() => SetIsCancelling(false)}
				Title={T("Cancel {plan}?", { plan: Props.PlanName })}
				Description={T("Paid tools keep working until {date}. After that you are on the free plan and nothing is deleted. You can come back at any time.", { date: Props.EndsOn })}
				ConfirmLabel={T("Cancel plan")}
				IsDangerous
				OnConfirm={async () => {
					const Outcome = await Run(() => CancelPlanAction(Props.Target), { Success: T("Cancelled. You will not be charged again.") });
					if (Outcome.Ok) Reload();
				}}
			/>
		</div>
	);
}

export function Confirming(Props: { Href: string; IsDone: boolean }) {
	const T = useT();
	const Router = useRouter();
	const Tries = useRef(0);
	const [IsSlow, SetIsSlow] = useState(false);
	useEffect(() => {
		if (Props.IsDone) return;
		const Timer = setInterval(() => {
			Tries.current += 1;
			if (Tries.current > 20) {
				SetIsSlow(true);
				clearInterval(Timer);
			} else Router.refresh();
		}, 2500);
		return () => clearInterval(Timer);
	}, [Props.IsDone, Router]);
	return (
		<div role="status" className="mb-6 flex items-center gap-3 rounded-lg bg-brand-soft px-4 py-3.5">
			{Props.IsDone ? <Check className="size-[18px] shrink-0 text-brand" aria-hidden /> : <LoaderCircle className="size-[18px] shrink-0 animate-spin text-brand" aria-hidden />}
			<p>{Props.IsDone ? T("Payment confirmed. Your paid tools are on.") : IsSlow ? T("The payment provider has not confirmed yet. This can take a few minutes. You will get a notification.") : T("Confirming your payment. This usually takes a few seconds.")}</p>
		</div>
	);
}
