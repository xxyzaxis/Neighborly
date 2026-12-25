"use server";

import { headers } from "next/headers";

import { RunAction } from "@/server/action";
import { AppError } from "@/server/errors";
import { CancelPlan, ChangePlan, OpenPortal, PreviewChange, ResumePlan, StartCheckout, type BillingTarget, type Interval, type PaidPlan } from "@/server/services/billing";
import { RequestPilot } from "@/server/services/pilots";
import { RequireViewer } from "@/server/session";

async function RequirePurchases() {
	if ((await headers()).get("user-agent")?.includes("NoPurchases")) throw new AppError("Plans cannot be changed in this app.", "forbidden");
}

type Choice = { Plan: PaidPlan; Interval: Interval };

export async function StartCheckoutAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => {
		await RequirePurchases();
		return StartCheckout(await RequireViewer(), Target, Wanted);
	});
}

export async function PreviewChangeAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => PreviewChange(await RequireViewer(), Target, Wanted));
}

export async function ChangePlanAction(Target: BillingTarget, Wanted: Choice) {
	return RunAction(async () => {
		await RequirePurchases();
		return ChangePlan(await RequireViewer(), Target, Wanted);
	});
}

export async function CancelPlanAction(Target: BillingTarget) {
	return RunAction(async () => CancelPlan(await RequireViewer(), Target));
}

export async function ResumePlanAction(Target: BillingTarget) {
	return RunAction(async () => ResumePlan(await RequireViewer(), Target));
}

export async function OpenPortalAction(Target: BillingTarget) {
	return RunAction(async () => {
		await RequirePurchases();
		return OpenPortal(await RequireViewer(), Target);
	});
}

export async function RequestPilotAction(Target: BillingTarget, Note: string) {
	return RunAction(async () => RequestPilot(await RequireViewer(), Target, Note));
}
