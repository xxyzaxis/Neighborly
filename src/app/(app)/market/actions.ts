"use server";

import { RunAction } from "@/server/action";
import { CreateListing, DeleteListing, RenewListing, SetListingStatus, UpdateListing, type ListingInput } from "@/server/services/listings";
import { MoveLoan, RequestLoan, type LoanStep } from "@/server/services/loans";
import { RequireViewer } from "@/server/session";

export async function CreateListingAction(Input: ListingInput & { CommunityId: string }) {
	return RunAction(async () => CreateListing(await RequireViewer(), Input));
}

export async function UpdateListingAction(Id: string, Input: ListingInput) {
	return RunAction(async () => UpdateListing(await RequireViewer(), Id, Input));
}

export async function SetListingStatusAction(Id: string, Status: string) {
	return RunAction(async () => SetListingStatus(await RequireViewer(), Id, Status));
}

export async function RenewListingAction(Id: string) {
	return RunAction(async () => RenewListing(await RequireViewer(), Id));
}

export async function DeleteListingAction(Id: string) {
	return RunAction(async () => DeleteListing(await RequireViewer(), Id));
}

export async function RequestLoanAction(ListingId: string, Input: { FromDate: string; DueDate: string; Message: string }) {
	return RunAction(async () => RequestLoan(await RequireViewer(), ListingId, Input));
}

export async function MoveLoanAction(Id: string, Step: LoanStep) {
	return RunAction(async () => MoveLoan(await RequireViewer(), Id, Step));
}
