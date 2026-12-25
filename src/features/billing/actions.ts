"use server";

import { RunAction } from "@/server/action";
import { CancelPlan, ChangePlan, OpenPortal, PreviewChange, ResumePlan, StartCheckout, type BillingTarget, type Interval, type PaidPlan } from "@/server/services/billing";
import { RequireViewer } from "@/server/session";

type Choice = { Plan: PaidPlan; Interval: Interval };

export async function StartCheckoutAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => StartCheckout(await RequireViewer(), Target, Wanted));
}

export async function PreviewChangeAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => PreviewChange(await RequireViewer(), Target, Wanted));
}

export async function ChangePlanAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => ChangePlan(await RequireViewer(), Target, Wanted));
}

export async function CancelPlanAction(Target: BillingTarget) {
	return RunAction(async () => CancelPlan(await RequireViewer(), Target));
}

export async function ResumePlanAction(Target: BillingTarget) {
	return RunAction(async () => ResumePlan(await RequireViewer(), Target));
}

export async function OpenPortalAction(Target: BillingTarget) {
	return RunAction(async () => OpenPortal(await RequireViewer(), Target));
}
