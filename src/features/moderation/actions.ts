"use server";

import { refresh } from "next/cache";

import { RunAction } from "@/server/action";
import { CreateAppeal, DecideAppeal } from "@/server/services/appeals";
import { CreateReport, DecideReport, DismissReports, LiftSanction, SanctionMember } from "@/server/services/moderation";
import { RequireViewer } from "@/server/session";

export async function SendReport(Input: Parameters<typeof CreateReport>[1]) {
	return RunAction(async () => CreateReport(await RequireViewer(), Input));
}

export async function DecideCase(ReportId: string, Input: Parameters<typeof DecideReport>[2]) {
	return RunAction(async () => {
		await DecideReport(await RequireViewer(), ReportId, Input);
		refresh();
	});
}

export async function DismissCases(CommunityId: string, ReportIds: string[], Reason: string) {
	return RunAction(async () => {
		await DismissReports(await RequireViewer(), CommunityId, ReportIds, Reason);
		refresh();
	});
}

export async function SanctionPerson(CommunityId: string, UserId: string, Input: Parameters<typeof SanctionMember>[3]) {
	return RunAction(async () => {
		await SanctionMember(await RequireViewer(), CommunityId, UserId, Input);
		refresh();
	});
}

export async function LiftPersonSanction(CommunityId: string, UserId: string, Kind: "ban" | "restrict") {
	return RunAction(async () => {
		await LiftSanction(await RequireViewer(), CommunityId, UserId, Kind);
		refresh();
	});
}

export async function SendAppeal(ActionId: string, Body: string) {
	return RunAction(async () => {
		await CreateAppeal(await RequireViewer(), ActionId, Body);
		refresh();
	});
}

export async function SettleAppeal(AppealId: string, Input: Parameters<typeof DecideAppeal>[2]) {
	return RunAction(async () => {
		await DecideAppeal(await RequireViewer(), AppealId, Input);
		refresh();
	});
}
