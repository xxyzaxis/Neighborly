"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { RunAction } from "@/server/action";
import { Env } from "@/server/env";
import * as Businesses from "@/server/services/businesses";
import * as Reviews from "@/server/services/reviews";
import * as Sponsorships from "@/server/services/sponsorships";
import { GetViewer, RequireViewer, type Viewer } from "@/server/session";

type Before = Record<string, unknown>;

function Act<Data>(Work: (Actor: Viewer) => Promise<Data>) {
	return RunAction(async () => {
		const Data = await Work(await RequireViewer());
		revalidatePath("/directory", "layout");
		return Data;
	});
}

export const SuggestBusiness = async (Input: Parameters<typeof Businesses.SuggestBusiness>[1]) => Act((Actor) => Businesses.SuggestBusiness(Actor, Input));
export const FindSimilar = async (Name: string) => RunAction(async () => Businesses.FindSimilarBusinesses(await RequireViewer(), Name));
export const UpdateBusiness = async (BusinessId: string, Input: Parameters<typeof Businesses.UpdateBusiness>[2], Before?: Before) => Act((Actor) => Businesses.UpdateBusiness(Actor, BusinessId, Input, Before));
export const SaveHours = async (BusinessId: string, Hours: unknown, Exceptions: unknown, Before?: Before) => Act((Actor) => Businesses.SaveHours(Actor, BusinessId, Hours, Exceptions ?? [], Before));
export const SavePhotos = async (BusinessId: string, Input: { LogoId: string | null; CoverId: string | null; GalleryIds: string[] }, Before?: Before) => Act((Actor) => Businesses.SavePhotos(Actor, BusinessId, Input, Before));
export const SaveServices = async (BusinessId: string, Input: { Name: string; Description: string; PriceLabel: string }[], Before?: Before) => Act((Actor) => Businesses.SaveServices(Actor, BusinessId, Input, Before));
export const AddUpdate = async (BusinessId: string, Body: string) => Act((Actor) => Businesses.AddUpdate(Actor, BusinessId, Body));
export const DeleteUpdate = async (BusinessId: string, UpdateId: string) => Act((Actor) => Businesses.DeleteUpdate(Actor, BusinessId, UpdateId));
export const SubmitClaim = async (BusinessId: string, Input: { Evidence: string; DocumentId: string | null }) => Act((Actor) => Businesses.SubmitClaim(Actor, BusinessId, Input));
export const AddClaimDocument = async (BusinessId: string, DocumentId: string) => Act((Actor) => Businesses.AddClaimDocument(Actor, BusinessId, DocumentId));
export const WithdrawClaim = async (BusinessId: string) => Act((Actor) => Businesses.WithdrawClaim(Actor, BusinessId));
export const FindSuccessors = async (BusinessId: string, Query: string) => RunAction(async () => Businesses.SearchSuccessors(await RequireViewer(), BusinessId, Query));
export const HandOverBusiness = async (BusinessId: string, UserId: string) => RunAction(async () => Businesses.HandOverBusiness(await RequireViewer(), BusinessId, UserId));
export const LeaveBusiness = async (BusinessId: string) => RunAction(async () => Businesses.LeaveBusiness(await RequireViewer(), BusinessId));
export const RecordNewsView = async (UpdateId: string) => RunAction(async () => Businesses.RecordNewsView(await RequireViewer(), UpdateId));
export const HideNews = async (BusinessId: string) => RunAction(async () => Businesses.HideNews(await RequireViewer(), BusinessId));

export const SaveReview = async (BusinessId: string, Input: { Rating: number; Body: string; MediaIds: string[] }) => Act((Actor) => Reviews.SaveReview(Actor, BusinessId, Input));
export const DeleteReview = async (ReviewId: string) => Act((Actor) => Reviews.DeleteReview(Actor, ReviewId));
export const ReplyToReview = async (ReviewId: string, Body: string) => Act((Actor) => Reviews.ReplyToReview(Actor, ReviewId, Body));

export const SubmitSponsorship = async (BusinessId: string, Input: { CommunityId: string; Title: string; Body: string; StartsOn: string; Weeks: number }) => Act((Actor) => Sponsorships.SubmitSponsorship(Actor, BusinessId, Input));
export const WithdrawSponsorship = async (Id: string) => Act((Actor) => Sponsorships.WithdrawSponsorship(Actor, Id));
export const StopSponsorship = async (Id: string) => Act((Actor) => Sponsorships.StopSponsorship(Actor, Id));
export const RecordImpression = async (Id: string) => RunAction(async () => Sponsorships.RecordImpression(await RequireViewer(), Id));
export const RecordSponsoredClick = async (Id: string) => RunAction(async () => Sponsorships.RecordSponsoredClick(await RequireViewer(), Id));
export const HideSponsorship = async (Id: string) => RunAction(async () => Sponsorships.HideSponsorship(await RequireViewer(), Id));

export async function RecordVisit(BusinessId: string, Kind: "Views" | "Contacts" | "Clicks") {
	return RunAction(async () => {
		const [Actor, Incoming] = await Promise.all([GetViewer(), headers()]);
		const Address = Incoming.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
		const Key = Actor?.Id ?? createHash("sha256").update(`${Env.AUTH_SECRET}:${Address}:${Incoming.get("user-agent")}`).digest("hex").slice(0, 32);
		await Businesses.RecordVisit(Key, Actor?.Id ?? null, BusinessId, Kind);
	});
}
