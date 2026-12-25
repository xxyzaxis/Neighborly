"use server";

import { RunAction } from "@/server/action";
import * as Facilities from "@/server/services/facilities";
import { RequireViewer } from "@/server/session";

export async function CreateFacility(CommunityId: string, Input: Facilities.FacilityFields) {
	return RunAction(async () => Facilities.CreateFacility(await RequireViewer(), CommunityId, Input));
}

export async function UpdateFacility(Id: string, Input: Facilities.FacilityFields, Before?: Record<string, unknown>) {
	return RunAction(async () => Facilities.UpdateFacility(await RequireViewer(), Id, Input, Before));
}

export async function ArchiveFacility(Id: string) {
	return RunAction(async () => Facilities.ArchiveFacility(await RequireViewer(), Id));
}

export async function BookSlot(Id: string, StartsAt: string) {
	return RunAction(async () => Facilities.BookSlot(await RequireViewer(), Id, StartsAt));
}

export async function CancelBooking(Id: string, Reason = "") {
	return RunAction(async () => Facilities.CancelBooking(await RequireViewer(), Id, Reason));
}
