"use server";

import { revalidatePath } from "next/cache";

import { RunAction } from "@/server/action";
import { ApplyAsAmbassador, LeaveAmbassadors } from "@/server/services/ambassadors";
import { RequireViewer } from "@/server/session";

export async function ApplyAction(Input: { Area: string; Motivation: string }) {
	return RunAction(async () => {
		await ApplyAsAmbassador(await RequireViewer(), Input);
		revalidatePath("/ambassadors");
	});
}

export async function LeaveAction() {
	return RunAction(async () => {
		await LeaveAmbassadors(await RequireViewer());
		revalidatePath("/ambassadors");
	});
}
