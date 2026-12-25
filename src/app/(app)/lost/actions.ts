"use server";

import { RunAction } from "@/server/action";
import { CreateLost, DeleteLost, SetLostResolved, UpdateLost, type LostInput } from "@/server/services/lost";
import { RequireViewer } from "@/server/session";

export async function CreateLostAction(Input: LostInput & { CommunityId: string }) {
	return RunAction(async () => CreateLost(await RequireViewer(), Input));
}

export async function UpdateLostAction(Id: string, Input: LostInput) {
	return RunAction(async () => UpdateLost(await RequireViewer(), Id, Input));
}

export async function SetLostResolvedAction(Id: string, IsResolved: boolean) {
	return RunAction(async () => SetLostResolved(await RequireViewer(), Id, IsResolved));
}

export async function DeleteLostAction(Id: string) {
	return RunAction(async () => DeleteLost(await RequireViewer(), Id));
}
