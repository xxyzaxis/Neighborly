import "server-only";

import { notFound } from "next/navigation";

import type { Viewer } from "@/server/session";
import { GetT } from "@/server/i18n";
import { RequirePageViewer } from "@/server/session";
import { GetBusiness, GetMyClaim, IsBusinessSaved } from "@/server/services/businesses";
import { CountRatings, GetMyReview, ListReviews, WhyNoReview } from "@/server/services/reviews";

export async function LoadProfile(Slug: string, Viewer: Viewer | null, ReviewPage: string | undefined) {
	const Business = await GetBusiness(Slug);
	if (!Business) notFound();
	const Page = Math.max(1, Math.min(200, Math.trunc(Number(ReviewPage)) || 1));
	const [T, Reviews, Ratings, Mine, WhyNot, IsSaved, Claim] = await Promise.all([
		GetT(),
		ListReviews(Viewer, Business.Id, Page),
		CountRatings(Business.Id),
		Viewer && GetMyReview(Viewer, Business.Id),
		Viewer && WhyNoReview(Viewer, Business),
		Viewer ? IsBusinessSaved(Viewer, Business.Id) : false,
		Viewer && !Business.OwnerId ? GetMyClaim(Viewer, Business.Id) : null,
	]);
	return { Business, Viewer, T, Reviews, Page, Ratings, Mine, WhyNot: WhyNot && T(WhyNot.message, WhyNot.Params), IsSaved, ClaimStatus: Claim?.Status ?? null };
}

export async function LoadOwned(Params: Promise<{ Slug: string }>) {
	const Viewer = await RequirePageViewer();
	const [T, Business] = await Promise.all([GetT(), GetBusiness((await Params).Slug)]);
	if (!Business || Business.OwnerId !== Viewer.Id) notFound();
	return { T, Viewer, Business };
}
