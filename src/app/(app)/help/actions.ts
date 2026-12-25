"use server";

import { RunAction } from "@/server/action";
import { AcceptHelper, CancelHelp, CompleteHelp, CreateHelp, DeleteHelp, ReopenHelp, RespondToHelp, UpdateHelp, WithdrawResponse, type HelpInput } from "@/server/services/help";
import { RequireViewer } from "@/server/session";

export async function CreateHelpAction(Input: HelpInput & { CommunityId: string }) {
	return RunAction(async () => CreateHelp(await RequireViewer(), Input));
}

export async function UpdateHelpAction(Id: string, Input: HelpInput) {
	return RunAction(async () => UpdateHelp(await RequireViewer(), Id, Input));
}

export async function RespondAction(Id: string, Message: string) {
	return RunAction(async () => RespondToHelp(await RequireViewer(), Id, Message));
}

export async function WithdrawAction(Id: string) {
	return RunAction(async () => WithdrawResponse(await RequireViewer(), Id));
}

export async function AcceptAction(Id: string, ResponseId: string) {
	return RunAction(async () => AcceptHelper(await RequireViewer(), Id, ResponseId));
}

export async function ReopenAction(Id: string) {
	return RunAction(async () => ReopenHelp(await RequireViewer(), Id));
}

export async function CompleteAction(Id: string, Note: string) {
	return RunAction(async () => CompleteHelp(await RequireViewer(), Id, Note));
}

export async function CancelAction(Id: string) {
	return RunAction(async () => CancelHelp(await RequireViewer(), Id));
}

export async function DeleteHelpAction(Id: string) {
	return RunAction(async () => DeleteHelp(await RequireViewer(), Id));
}
