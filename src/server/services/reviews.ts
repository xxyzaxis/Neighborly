import "server-only";

import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { AttachMedia } from "../media";
import { Notify } from "../notify";
import { NotBlocked, RequireGoodStanding, RequirePlatform } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

import { PlaceLat, PlaceLng, Distance, RecountRating, RequireOwner } from "./businesses";

const Reviews = Tables.BusinessReviews;
const Input = z.object({
	Rating: z.number("Choose a star rating.").int().min(1, "Choose a star rating.").max(5),
	Body: z.string().trim().max(2000, "This text is too long. Shorten it a little.").default(""),
	MediaIds: z.array(z.uuid()).max(4, "Add up to 4 photos.").default([]),
});

async function LoadPhotos(ReviewIds: string[]) {
	return ReviewIds.length === 0 ? [] : Db.select().from(Tables.ReviewMedia).where(inArray(Tables.ReviewMedia.ReviewId, ReviewIds)).orderBy(asc(Tables.ReviewMedia.MediaId));
}

export async function ListReviews(Reader: Viewer | null, BusinessId: string, Page = 1, Size = 10) {
	const Where = and(eq(Reviews.BusinessId, BusinessId), isNull(Reviews.RemovedAt), Reader ? and(ne(Reviews.AuthorId, Reader.Id), NotBlocked(Reader.Id, Reviews.AuthorId)) : undefined);
	const Rows = await Db.select({ Id: Reviews.Id, Rating: Reviews.Rating, Body: Reviews.Body, Reply: Reviews.Reply, RepliedAt: Reviews.RepliedAt, CreatedAt: Reviews.CreatedAt, AuthorId: Tables.user.id, AuthorName: Tables.user.name, AuthorImage: Tables.user.image })
		.from(Reviews).innerJoin(Tables.user, eq(Tables.user.id, Reviews.AuthorId)).where(Where).orderBy(desc(Reviews.CreatedAt), desc(Reviews.Id)).limit(Size + 1).offset((Math.max(1, Math.min(200, Page)) - 1) * Size);
	const Shown = Rows.slice(0, Size);
	const Photos = await LoadPhotos(Shown.map((Item) => Item.Id));
	return {
		HasMore: Rows.length > Size,
		Items: Shown.map(({ AuthorId, AuthorName, AuthorImage, ...Item }) => ({
			...Item,
			MediaIds: Photos.filter((Photo) => Photo.ReviewId === Item.Id).map((Photo) => Photo.MediaId),
			Author: Reader ? { Id: AuthorId, Name: AuthorName, Image: AuthorImage } : { Id: null, Name: AuthorName.split(/\s+/).map((Word, Position) => (Position === 0 ? Word : `${[...Word][0]}.`)).slice(0, 2).join(" "), Image: null },
		})),
	};
}
export type ReviewItem = Awaited<ReturnType<typeof ListReviews>>["Items"][number];

export async function CountRatings(BusinessId: string) {
	const Rows = await Db.select({ Rating: Reviews.Rating, Total: sql<number>`count(*)::int` }).from(Reviews).where(and(eq(Reviews.BusinessId, BusinessId), isNull(Reviews.RemovedAt))).groupBy(Reviews.Rating);
	return [5, 4, 3, 2, 1].map((Rating) => ({ Rating, Total: Rows.find((Row) => Row.Rating === Rating)?.Total ?? 0 }));
}

export async function GetMyReview(Actor: Viewer, BusinessId: string) {
	const [Found] = await Db.select({ Id: Reviews.Id, Rating: Reviews.Rating, Body: Reviews.Body, Reply: Reviews.Reply, RepliedAt: Reviews.RepliedAt, CreatedAt: Reviews.CreatedAt, RemovedAt: Reviews.RemovedAt }).from(Reviews).where(and(eq(Reviews.BusinessId, BusinessId), eq(Reviews.AuthorId, Actor.Id)));
	if (!Found) return null;
	const { RemovedAt, ...Item } = Found;
	return { ...Item, IsRemoved: RemovedAt !== null, MediaIds: (await LoadPhotos([Found.Id])).map((Photo) => Photo.MediaId) };
}

export async function WhyNoReview(Actor: Viewer, Business: { Id: string; OwnerId: string | null }): Promise<AppError | null> {
	if (Business.OwnerId === Actor.Id) return new AppError("You cannot review your own business.", "forbidden");
	const [Target] = await Db.select({ Category: Tables.Businesses.Category, PlaceId: Tables.Businesses.PlaceId, Lat: PlaceLat, Lng: PlaceLng }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Business.Id));
	const IsNear = Target && or(Target.PlaceId ? eq(Tables.Businesses.PlaceId, Target.PlaceId) : undefined, Target.Lat !== null && Target.Lng !== null ? sql`${Distance(PlaceLat, PlaceLng, { Lat: Target.Lat, Lng: Target.Lng })} < 15` : undefined);
	const [Rival] = Target && IsNear && Target.Category !== "other" ? await Db.select({ Name: Tables.Businesses.Name }).from(Tables.Businesses).where(and(eq(Tables.Businesses.OwnerId, Actor.Id), eq(Tables.Businesses.Category, Target.Category), isNull(Tables.Businesses.RemovedAt), IsNear)).limit(1) : [];
	if (Rival) return new AppError("You run {name}, a business of the same kind nearby, so you cannot review this one. It keeps ratings fair for both of you.", "forbidden", undefined, { name: Rival.Name });
	const [Account] = await Db.select({ CreatedAt: Tables.Profiles.CreatedAt, Communities: sql<number>`(select count(*)::int from memberships where user_id = ${Actor.Id} and status = 'active')` }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Actor.Id));
	if (!Account || Account.CreatedAt.getTime() > Date.now() - 7 * 86_400_000) return new AppError("You can write reviews once your account is a week old. It keeps ratings honest.", "forbidden");
	if (Account.Communities === 0) return new AppError("Join a community first. Reviews come from neighbors.", "forbidden");
	return null;
}

export async function SaveReview(Actor: Viewer, BusinessId: string, Values: z.input<typeof Input>) {
	RequireGoodStanding(Actor);
	const Review = Input.parse(Values);
	await RateLimit(`review:${Actor.Id}`, 10, 86_400);
	await Db.transaction(async (Change) => {
		const [Business] = await Change.select().from(Tables.Businesses).where(and(eq(Tables.Businesses.Id, BusinessId), isNull(Tables.Businesses.RemovedAt))).for("update");
		if (!Business) throw new AppError("Not found.", "not_found");
		const Reason = await WhyNoReview(Actor, Business);
		if (Reason) throw Reason;
		const [Existing] = await Change.select().from(Reviews).where(and(eq(Reviews.BusinessId, BusinessId), eq(Reviews.AuthorId, Actor.Id)));
		if (Existing?.RemovedAt) throw new AppError("Your review was removed by a moderator, so it cannot be changed.", "forbidden");
		const [Saved] = Existing
			? await Change.update(Reviews).set({ Rating: Review.Rating, Body: Review.Body }).where(eq(Reviews.Id, Existing.Id)).returning()
			: await Change.insert(Reviews).values({ BusinessId, AuthorId: Actor.Id, Rating: Review.Rating, Body: Review.Body }).returning();
		await AttachMedia(Actor, Review.MediaIds, "public", null, Change);
		await Change.delete(Tables.ReviewMedia).where(eq(Tables.ReviewMedia.ReviewId, Saved!.Id));
		if (Review.MediaIds.length > 0) await Change.insert(Tables.ReviewMedia).values([...new Set(Review.MediaIds)].map((MediaId) => ({ ReviewId: Saved!.Id, MediaId })));
		await RecountRating(Change, BusinessId);
		if (!Existing && Business.OwnerId) await Notify([Business.OwnerId], { Kind: "business", Template: "{actor} reviewed {name}", Params: { actor: Actor.Name, name: Business.Name }, Href: `/directory/${Business.Slug}#reviews`, ActorId: Actor.Id }, Change);
	});
}

export async function DeleteReview(Actor: Viewer, ReviewId: string) {
	await Db.transaction(async (Change) => {
		const [Found] = await Change.select().from(Reviews).where(and(eq(Reviews.Id, ReviewId), eq(Reviews.AuthorId, Actor.Id), isNull(Reviews.RemovedAt)));
		if (!Found) throw new AppError("Not found.", "not_found");
		await Change.select({ Id: Tables.Businesses.Id }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Found.BusinessId)).for("update");
		await Change.delete(Reviews).where(eq(Reviews.Id, ReviewId));
		await RecountRating(Change, Found.BusinessId);
	});
}

export async function ReplyToReview(Actor: Viewer, ReviewId: string, Body: string) {
	RequireGoodStanding(Actor);
	const Reply = z.string().trim().max(1000, "This text is too long. Shorten it a little.").parse(Body);
	const [Found] = await Db.select().from(Reviews).where(and(eq(Reviews.Id, ReviewId), isNull(Reviews.RemovedAt)));
	if (!Found) throw new AppError("Not found.", "not_found");
	const Business = await RequireOwner(Actor, Found.BusinessId);
	await RateLimit(`review-reply:${Actor.Id}`, 40, 86_400);
	await Db.update(Reviews).set({ Reply: Reply || null, RepliedAt: Reply ? new Date() : null }).where(eq(Reviews.Id, ReviewId));
	if (Reply && !Found.Reply) await Notify([Found.AuthorId], { Kind: "business", Template: "{name} replied to your review", Params: { name: Business.Name }, Href: `/directory/${Business.Slug}#reviews`, ActorId: Actor.Id });
}

export async function SetReviewRemoved(Actor: Viewer, ReviewId: string, IsRemoved: boolean, Reason: string) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().min(3, "Give the person a reason.").max(500).parse(Reason);
	await Db.transaction(async (Change) => {
		const [Found] = await Change.select().from(Reviews).where(eq(Reviews.Id, ReviewId)).for("update");
		if (!Found) throw new AppError("Not found.", "not_found");
		await Change.update(Reviews).set({ RemovedAt: IsRemoved ? new Date() : null }).where(eq(Reviews.Id, ReviewId));
		await RecountRating(Change, Found.BusinessId);
		const [Business] = await Change.select({ Name: Tables.Businesses.Name }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, Found.BusinessId));
		if (IsRemoved) await Notify([Found.AuthorId], { Kind: "moderation", Template: "Your review of {name} was removed: {reason}", Params: { name: Business!.Name, reason: Note }, Href: "/settings/appeals" }, Change);
		await Audit(Actor.Id, IsRemoved ? "review.removed" : "review.restored", { TargetType: "review", TargetId: ReviewId, Data: { Reason: Note } }, Change);
	});
}
