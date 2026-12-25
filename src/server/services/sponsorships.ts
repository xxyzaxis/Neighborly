import "server-only";

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { Notify } from "../notify";
import { RequireGoodStanding, RequirePlatform } from "../permissions";
import { RateLimit } from "../ratelimit";
import type { Viewer } from "../session";

import { RequireOwner } from "./businesses";

const Ads = Tables.Sponsorships;
const Fields = {
	Id: Ads.Id,
	Title: Ads.Title,
	Body: Ads.Body,
	Status: Ads.Status,
	PaidAt: Ads.PaidAt,
	StartsAt: Ads.StartsAt,
	EndsAt: Ads.EndsAt,
	Impressions: Ads.Impressions,
	Clicks: Ads.Clicks,
	CreatedAt: Ads.CreatedAt,
	Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug },
};

export async function ListSponsorable(Actor: Viewer, BusinessId: string) {
	const Business = await RequireOwner(Actor, BusinessId);
	return Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Members: sql<number>`(select count(*)::int from memberships m where m.community_id = "communities"."id" and m.status = 'active')` })
		.from(Tables.Communities)
		.where(and(isNull(Tables.Communities.DeletedAt), eq(Tables.Communities.Privacy, "public"), inArray(Tables.Communities.Kind, ["neighborhood", "group"]), Business.Lat !== null && Business.Lng !== null ? or(isNull(Tables.Communities.Lat), and(sql`abs(${Tables.Communities.Lat} - ${Business.Lat}::float8) < 0.3`, sql`abs(${Tables.Communities.Lng} - ${Business.Lng}::float8) < 0.45`)) : undefined))
		.orderBy(asc(Tables.Communities.Name)).limit(100);
}

export async function SubmitSponsorship(Actor: Viewer, BusinessId: string, Input: { CommunityId: string; Title: string; Body: string; StartsOn: string; Weeks: number }) {
	RequireGoodStanding(Actor);
	await RequireOwner(Actor, BusinessId);
	const Values = z.object({
		CommunityId: z.uuid("Choose a community."),
		Title: z.string().trim().min(3, "Enter a short headline.").max(60, "This text is too long. Shorten it a little."),
		Body: z.string().trim().max(140, "This text is too long. Shorten it a little."),
		StartsOn: z.iso.date("Choose a start date."),
		Weeks: z.number().int().min(1).max(12),
	}).parse(Input);
	if (!(await ListSponsorable(Actor, BusinessId)).some((Community) => Community.Id === Values.CommunityId)) throw new AppError("Choose a community.", "invalid", "CommunityId");
	const StartsAt = new Date(`${Values.StartsOn}T00:00:00Z`);
	if (StartsAt.getTime() < Date.now() - 86_400_000 || StartsAt.getTime() > Date.now() + 120 * 86_400_000) throw new AppError("Choose a start date within the next four months.", "invalid", "StartsOn");
	await RateLimit(`sponsorship:${BusinessId}`, 10, 86_400);
	await Db.insert(Ads).values({ BusinessId, CommunityId: Values.CommunityId, Title: Values.Title, Body: Values.Body, StartsAt, EndsAt: new Date(StartsAt.getTime() + Values.Weeks * 7 * 86_400_000) });
}

export async function WithdrawSponsorship(Actor: Viewer, SponsorshipId: string) {
	const [Found] = await Db.select().from(Ads).where(eq(Ads.Id, SponsorshipId));
	if (!Found) throw new AppError("Not found.", "not_found");
	await RequireOwner(Actor, Found.BusinessId);
	const Gone = await Db.delete(Ads).where(and(eq(Ads.Id, SponsorshipId), isNull(Ads.PaidAt))).returning({ Id: Ads.Id });
	if (Gone.length === 0) throw new AppError("A paid sponsorship cannot be withdrawn here. Contact support.", "conflict");
}

export async function ListMySponsorships(Actor: Viewer, BusinessId: string) {
	await RequireOwner(Actor, BusinessId);
	return Db.select(Fields).from(Ads).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Ads.CommunityId)).where(eq(Ads.BusinessId, BusinessId)).orderBy(desc(Ads.CreatedAt)).limit(50);
}
export type SponsorshipItem = Awaited<ReturnType<typeof ListMySponsorships>>[number];

export async function ListSponsorships(Actor: Viewer, Input: { Status?: "pending" | "approved" | "rejected"; Page?: number } = {}) {
	RequirePlatform(Actor, "moderator");
	const Page = Math.max(1, Math.min(200, Input.Page ?? 1));
	const Rows = await Db.select({ ...Fields, Business: { Id: Tables.Businesses.Id, Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug } })
		.from(Ads).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Ads.CommunityId)).innerJoin(Tables.Businesses, eq(Tables.Businesses.Id, Ads.BusinessId))
		.where(eq(Ads.Status, Input.Status ?? "pending")).orderBy(desc(Ads.CreatedAt)).limit(26).offset((Page - 1) * 25);
	return { Items: Rows.slice(0, 25), HasMore: Rows.length > 25 };
}

async function LoadForStaff(SponsorshipId: string) {
	const [Found] = await Db.select({ Ad: Ads, Business: Tables.Businesses }).from(Ads).innerJoin(Tables.Businesses, eq(Tables.Businesses.Id, Ads.BusinessId)).where(eq(Ads.Id, SponsorshipId));
	if (!Found) throw new AppError("Not found.", "not_found");
	return Found;
}

export async function DecideSponsorship(Actor: Viewer, SponsorshipId: string, Input: { IsApproved: boolean; Note?: string }) {
	RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().max(500, "This text is too long. Shorten it a little.").parse(Input.Note ?? "");
	if (!Input.IsApproved && !Note) throw new AppError("Give the person a reason.", "invalid", "Note");
	const { Ad, Business } = await LoadForStaff(SponsorshipId);
	if (Business.OwnerId === Actor.Id) throw new AppError("You cannot decide your own request.", "forbidden");
	await Db.transaction(async (Change) => {
		const Changed = await Change.update(Ads).set({ Status: Input.IsApproved ? "approved" : "rejected" }).where(and(eq(Ads.Id, SponsorshipId), eq(Ads.Status, "pending"))).returning({ Id: Ads.Id });
		if (Changed.length === 0) throw new AppError("Someone already decided this.", "conflict");
		if (Business.OwnerId) await Notify([Business.OwnerId], { Kind: "business", Template: Input.IsApproved ? "Your sponsorship \"{title}\" was approved" : "Your sponsorship \"{title}\" was not approved: {reason}", Params: { title: Ad.Title, reason: Note }, Href: `/directory/${Business.Slug}/manage/sponsorships` }, Change);
		await Audit(Actor.Id, Input.IsApproved ? "sponsorship.approved" : "sponsorship.rejected", { CommunityId: Ad.CommunityId, TargetType: "sponsorship", TargetId: SponsorshipId, Data: { Note } }, Change);
	});
}

export async function RecordSponsorshipPayment(Actor: Viewer, SponsorshipId: string) {
	RequirePlatform(Actor, "admin");
	const { Ad } = await LoadForStaff(SponsorshipId);
	if (Ad.Status !== "approved") throw new AppError("Approve the sponsorship before recording a payment.", "conflict");
	const Delay = Math.max(0, Date.now() - Ad.StartsAt.getTime());
	await Db.transaction(async (Change) => {
		const Changed = await Change.update(Ads).set({ PaidAt: new Date(), StartsAt: new Date(Ad.StartsAt.getTime() + Delay), EndsAt: new Date(Ad.EndsAt.getTime() + Delay) }).where(and(eq(Ads.Id, SponsorshipId), isNull(Ads.PaidAt))).returning({ Id: Ads.Id });
		if (Changed.length === 0) throw new AppError("This is already marked as paid.", "conflict");
		await Audit(Actor.Id, "sponsorship.paid", { CommunityId: Ad.CommunityId, TargetType: "sponsorship", TargetId: SponsorshipId }, Change);
	});
}

function Visible(Actor: Viewer) {
	return and(
		eq(Ads.Status, "approved"), isNotNull(Ads.PaidAt), lte(Ads.StartsAt, sql`now()`), gt(Ads.EndsAt, sql`now()`),
		sql`exists (select 1 from memberships m where m.community_id = ${Ads.CommunityId} and m.user_id = ${Actor.Id} and m.status = 'active')`,
		sql`not exists (select 1 from hidden_sponsorships h where h.sponsorship_id = ${Ads.Id} and h.user_id = ${Actor.Id})`,
	);
}

const Turn = cache(() => ({ IsTaken: false }));

export async function PickSponsorship(Actor: Viewer, CommunityIds: string[]) {
	const Once = Turn();
	if (Once.IsTaken || CommunityIds.length === 0) return null;
	Once.IsTaken = true;
	const [Found] = await Db.select({ Id: Ads.Id, Title: Ads.Title, Body: Ads.Body, CommunityName: Tables.Communities.Name, BusinessName: Tables.Businesses.Name, Slug: Tables.Businesses.Slug, Category: Tables.Businesses.Category, LogoId: Tables.Businesses.LogoId, CoverId: Tables.Businesses.CoverId })
		.from(Ads).innerJoin(Tables.Businesses, eq(Tables.Businesses.Id, Ads.BusinessId)).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Ads.CommunityId))
		.where(and(
			Visible(Actor), inArray(Ads.CommunityId, CommunityIds), isNull(Tables.Businesses.RemovedAt), or(isNull(Tables.Businesses.OwnerId), ne(Tables.Businesses.OwnerId, Actor.Id)),
			sql`not exists (select 1 from rate_limits r where r.key = ${`sponsored:${Actor.Id}`} and r.reset_at > now() and r.count >= 6)`,
			sql`not exists (select 1 from rate_limits r where r.key = ${`sponsored:${Actor.Id}:`} || ${Ads.Id}::text and r.reset_at > now() and r.count >= 3)`,
		)).orderBy(asc(Ads.Impressions), asc(Ads.Id)).limit(1);
	return Found ?? null;
}

async function Record(Actor: Viewer, SponsorshipId: string, Column: "Impressions" | "Clicks", Limits: [string, number][]) {
	const [Found] = await Db.select({ Id: Ads.Id }).from(Ads).where(and(eq(Ads.Id, z.uuid().parse(SponsorshipId)), Visible(Actor)));
	if (!Found) return;
	try {
		for (const [Key, Limit] of Limits) await RateLimit(Key, Limit, 86_400);
	} catch (Caught) {
		if (Caught instanceof AppError) return;
		throw Caught;
	}
	await Db.update(Ads).set({ [Column]: sql`${Ads[Column]} + 1` }).where(eq(Ads.Id, SponsorshipId));
}

export async function RecordImpression(Actor: Viewer, SponsorshipId: string) {
	await Record(Actor, SponsorshipId, "Impressions", [[`sponsored:${Actor.Id}`, 6], [`sponsored:${Actor.Id}:${SponsorshipId}`, 3]]);
}

export async function RecordSponsoredClick(Actor: Viewer, SponsorshipId: string) {
	await Record(Actor, SponsorshipId, "Clicks", [[`sponsored-click:${Actor.Id}:${SponsorshipId}`, 1]]);
}

export async function HideSponsorship(Actor: Viewer, SponsorshipId: string) {
	const [Found] = await Db.select({ Id: Ads.Id }).from(Ads).where(eq(Ads.Id, z.uuid().parse(SponsorshipId)));
	if (Found) await Db.insert(Tables.HiddenSponsorships).values({ SponsorshipId, UserId: Actor.Id }).onConflictDoNothing();
}
