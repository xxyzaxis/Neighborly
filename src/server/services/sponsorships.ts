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

import { PlaceLat, PlaceLng, RequireOwner } from "./businesses";

const Ads = Tables.Sponsorships;
const Picture = sql<string | null>`coalesce(${Tables.Businesses.LogoId}, ${Tables.Businesses.CoverId})`;
const IsWaiting = or(eq(Ads.Status, "pending"), and(eq(Ads.Status, "approved"), isNotNull(Ads.PausedAt), isNull(Ads.StoppedAt)));
const Fields = {
	Id: Ads.Id,
	Title: Ads.Title,
	Body: Ads.Body,
	Status: Ads.Status,
	PriceCents: Ads.PriceCents,
	PaidCents: Ads.PaidCents,
	PaidAt: Ads.PaidAt,
	StartsAt: Ads.StartsAt,
	EndsAt: Ads.EndsAt,
	Impressions: Ads.Impressions,
	Clicks: Ads.Clicks,
	PausedAt: Ads.PausedAt,
	StoppedAt: Ads.StoppedAt,
	CreatedAt: Ads.CreatedAt,
	Community: { Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug },
};

export async function ListSponsorable(Actor: Viewer, BusinessId: string) {
	await RequireOwner(Actor, BusinessId);
	const [Business] = await Db.select({ Lat: PlaceLat, Lng: PlaceLng }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, BusinessId));
	return Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Members: sql<number>`(select count(*)::int from memberships m where m.community_id = "communities"."id" and m.status = 'active')` })
		.from(Tables.Communities)
		.where(and(isNull(Tables.Communities.DeletedAt), eq(Tables.Communities.Privacy, "public"), inArray(Tables.Communities.Kind, ["neighborhood", "group"]), Business && Business.Lat !== null && Business.Lng !== null ? or(isNull(Tables.Communities.Lat), and(sql`abs(${Tables.Communities.Lat} - ${Business.Lat}::float8) < 0.3`, sql`abs(${Tables.Communities.Lng} - ${Business.Lng}::float8) < 0.45`)) : undefined))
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
	const EndsAt = new Date(StartsAt.getTime() + Values.Weeks * 7 * 86_400_000);
	await Db.transaction(async (Change) => {
		await Change.select({ Id: Tables.Businesses.Id }).from(Tables.Businesses).where(eq(Tables.Businesses.Id, BusinessId)).for("update");
		const [Repeat] = await Change.select({ Id: Ads.Id }).from(Ads).where(and(eq(Ads.BusinessId, BusinessId), eq(Ads.CommunityId, Values.CommunityId), eq(Ads.Title, Values.Title), eq(Ads.Body, Values.Body), eq(Ads.StartsAt, StartsAt), eq(Ads.EndsAt, EndsAt), eq(Ads.Status, "pending"))).limit(1);
		if (Repeat) return;
		await RateLimit(`sponsorship:${BusinessId}`, 10, 86_400);
		await Change.insert(Ads).values({ BusinessId, CommunityId: Values.CommunityId, Title: Values.Title, Body: Values.Body, StartsAt, EndsAt });
	});
}

export async function WithdrawSponsorship(Actor: Viewer, SponsorshipId: string) {
	const [Found] = await Db.select().from(Ads).where(eq(Ads.Id, SponsorshipId));
	if (!Found) throw new AppError("Not found.", "not_found");
	await RequireOwner(Actor, Found.BusinessId);
	const Gone = await Db.delete(Ads).where(and(eq(Ads.Id, SponsorshipId), isNull(Ads.PaidAt), ne(Ads.Status, "rejected"))).returning({ Id: Ads.Id });
	if (Gone.length === 0) throw Found.Status === "rejected" ? new AppError("This sponsorship was already declined.", "conflict") : new AppError("This sponsorship is already paid. Stop it instead.", "conflict");
}

export async function StopSponsorship(Actor: Viewer, SponsorshipId: string, Reason = "") {
	const { Ad, Business } = await LoadForStaff(z.uuid().parse(SponsorshipId));
	const IsOwner = Business.OwnerId === Actor.Id && !Business.RemovedAt;
	if (!IsOwner) RequirePlatform(Actor, "moderator");
	const Note = z.string().trim().max(500, "This text is too long. Shorten it a little.").parse(Reason);
	if (!IsOwner && !Note) throw new AppError("Give the person a reason.", "invalid", "Note");
	await Db.transaction(async (Change) => {
		const Changed = await Change.update(Ads).set({ StoppedAt: new Date() }).where(and(eq(Ads.Id, SponsorshipId), eq(Ads.Status, "approved"), isNull(Ads.StoppedAt), gt(Ads.EndsAt, sql`now()`))).returning({ Id: Ads.Id });
		if (Changed.length === 0) throw new AppError("This sponsorship is no longer running.", "conflict");
		if (!IsOwner && Business.OwnerId) await Notify([Business.OwnerId], { Kind: "business", Template: "We stopped your sponsorship {title}: {reason}", Params: { title: Ad.Title, reason: Note }, Href: `/directory/${Business.Slug}/manage/sponsorships` }, Change);
		await Audit(Actor.Id, "sponsorship.stopped", { CommunityId: Ad.CommunityId, TargetType: "sponsorship", TargetId: SponsorshipId, Data: { Note, By: IsOwner ? "owner" : "staff" } }, Change);
	});
}

export async function ListMySponsorships(Actor: Viewer, BusinessId: string) {
	await RequireOwner(Actor, BusinessId);
	return Db.select(Fields).from(Ads).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Ads.CommunityId)).where(eq(Ads.BusinessId, BusinessId)).orderBy(desc(Ads.CreatedAt)).limit(50);
}
export type SponsorshipItem = Awaited<ReturnType<typeof ListMySponsorships>>[number];

export async function ListSponsorships(Actor: Viewer, Input: { Status?: "pending" | "approved" | "rejected"; Page?: number } = {}) {
	RequirePlatform(Actor, "moderator");
	const Page = Math.max(1, Math.min(200, Input.Page ?? 1));
	const Status = Input.Status ?? "pending";
	const Rows = await Db.select({ ...Fields, ShownName: Ads.ShownName, ShownMediaId: Ads.ShownMediaId, ShownCategory: Ads.ShownCategory, Business: { Id: Tables.Businesses.Id, Name: Tables.Businesses.Name, Slug: Tables.Businesses.Slug, Category: Tables.Businesses.Category, MediaId: Picture } })
		.from(Ads).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Ads.CommunityId)).innerJoin(Tables.Businesses, eq(Tables.Businesses.Id, Ads.BusinessId))
		.where(Status === "pending" ? IsWaiting : Status === "approved" ? and(eq(Ads.Status, "approved"), or(isNull(Ads.PausedAt), isNotNull(Ads.StoppedAt))) : eq(Ads.Status, Status)).orderBy(desc(Ads.CreatedAt)).limit(26).offset((Page - 1) * 25);
	return { Items: Rows.slice(0, 25), HasMore: Rows.length > 25 };
}

async function LoadForStaff(SponsorshipId: string) {
	const [Found] = await Db.select({ Ad: Ads, Business: Tables.Businesses }).from(Ads).innerJoin(Tables.Businesses, eq(Tables.Businesses.Id, Ads.BusinessId)).where(eq(Ads.Id, SponsorshipId));
	if (!Found) throw new AppError("Not found.", "not_found");
	return Found;
}

const Price = z.number("Enter the price you agreed on, for example 40.").int().min(100, "Enter a price of at least 1 euro.").max(10_000_000, "Enter a price of at most 100,000 euros.");
const InEuros = (Cents: number) => `€${(Cents / 100).toLocaleString("en-US", { minimumFractionDigits: Cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

export async function DecideSponsorship(Actor: Viewer, SponsorshipId: string, Input: { IsApproved: boolean; Note?: string; PriceCents?: number | null }) {
	RequirePlatform(Actor, "moderator");
	const Agreed = Price.nullish().parse(Input.PriceCents) ?? null;
	const Note = z.string().trim().max(500, "This text is too long. Shorten it a little.").parse(Input.Note ?? "");
	if (!Input.IsApproved && !Note) throw new AppError("Give the person a reason.", "invalid", "Note");
	const { Ad, Business: { Id: BusinessId } } = await LoadForStaff(SponsorshipId);
	await Db.transaction(async (Change) => {
		const [Locked] = await Change.select().from(Tables.Businesses).where(eq(Tables.Businesses.Id, BusinessId)).for("update");
		const Business = Locked!;
		if (Business.OwnerId === Actor.Id) throw new AppError("You cannot decide your own request.", "forbidden");
		const [Current] = await Change.select({ PriceCents: Ads.PriceCents, PaidAt: Ads.PaidAt }).from(Ads).where(eq(Ads.Id, SponsorshipId)).for("update");
		const PriceCents = Current?.PaidAt ? Current.PriceCents : (Agreed ?? Current?.PriceCents ?? null);
		if (Input.IsApproved && PriceCents === null && !Current?.PaidAt) throw new AppError("Enter the price you agreed on, for example 40.", "invalid", "PriceCents");
		const Waited = sql`case when ${Ads.PaidAt} is null or ${Ads.PausedAt} is null then interval '0' else greatest(interval '0', now() - greatest(${Ads.PausedAt}, ${Ads.StartsAt})) end`;
		const Shown = { PriceCents, ShownName: Business.Name, ShownCategory: Business.Category, ShownMediaId: Business.LogoId ?? Business.CoverId, EndsAt: sql`${Ads.EndsAt} + ${Waited}` };
		const Changed = await Change.update(Ads).set({ Status: Input.IsApproved ? "approved" : "rejected", PausedAt: null, ...(Input.IsApproved ? Shown : {}) }).where(and(eq(Ads.Id, SponsorshipId), IsWaiting)).returning({ Id: Ads.Id });
		if (Changed.length === 0) throw new AppError("Someone already decided this.", "conflict");
		if (Business.OwnerId) await Notify([Business.OwnerId], { Kind: "business", Template: Input.IsApproved ? (PriceCents === null || Current?.PaidAt ? "Your sponsorship \"{title}\" was approved" : "Your sponsorship \"{title}\" was approved for {price}. It starts after we receive the payment.") : "Your sponsorship \"{title}\" was not approved: {reason}", Params: { title: Ad.Title, reason: Note, price: InEuros(PriceCents ?? 0) }, Href: `/directory/${Business.Slug}/manage/sponsorships` }, Change);
		await Audit(Actor.Id, Input.IsApproved ? "sponsorship.approved" : "sponsorship.rejected", { CommunityId: Ad.CommunityId, TargetType: "sponsorship", TargetId: SponsorshipId, Data: { Title: Ad.Title, Note, ...(Input.IsApproved ? { PriceCents } : {}) } }, Change);
	});
}

export async function RecordSponsorshipPayment(Actor: Viewer, SponsorshipId: string, Received?: number | null) {
	RequirePlatform(Actor, "admin");
	const { Ad } = await LoadForStaff(SponsorshipId);
	if (Ad.StoppedAt) throw new AppError("This sponsorship is no longer running.", "conflict");
	if (Ad.Status !== "approved" || Ad.PausedAt) throw new AppError("Approve the sponsorship before recording a payment.", "conflict");
	const PaidCents = Price.parse(Received ?? Ad.PriceCents);
	const Delay = Math.max(0, Date.now() - Ad.StartsAt.getTime());
	await Db.transaction(async (Change) => {
		const Changed = await Change.update(Ads).set({ PaidAt: new Date(), PaidCents, PriceCents: Ad.PriceCents ?? PaidCents, StartsAt: new Date(Ad.StartsAt.getTime() + Delay), EndsAt: new Date(Ad.EndsAt.getTime() + Delay) }).where(and(eq(Ads.Id, SponsorshipId), isNull(Ads.PaidAt))).returning({ Id: Ads.Id });
		if (Changed.length === 0) throw new AppError("This is already marked as paid.", "conflict");
		await Audit(Actor.Id, "sponsorship.paid", { CommunityId: Ad.CommunityId, TargetType: "sponsorship", TargetId: SponsorshipId, Data: { Title: Ad.Title, PaidCents } }, Change);
	});
}

function Visible(Actor: Viewer) {
	return and(
		eq(Ads.Status, "approved"), isNull(Ads.PausedAt), isNull(Ads.StoppedAt), isNotNull(Ads.PaidAt), lte(Ads.StartsAt, sql`now()`), gt(Ads.EndsAt, sql`now()`),
		sql`exists (select 1 from memberships m where m.community_id = ${Ads.CommunityId} and m.user_id = ${Actor.Id} and m.status = 'active')`,
		sql`not exists (select 1 from hidden_sponsorships h where h.sponsorship_id = ${Ads.Id} and h.user_id = ${Actor.Id})`,
	);
}

const Turn = cache(() => ({ IsTaken: false }));

export async function PickSponsorship(Actor: Viewer, CommunityIds: string[]) {
	const Once = Turn();
	if (Once.IsTaken || CommunityIds.length === 0) return null;
	Once.IsTaken = true;
	const [Found] = await Db.select({ Id: Ads.Id, Title: Ads.Title, Body: Ads.Body, CommunityName: Tables.Communities.Name, BusinessName: sql<string>`coalesce(${Ads.ShownName}, ${Tables.Businesses.Name})`, Slug: Tables.Businesses.Slug, Category: sql<string>`coalesce(${Ads.ShownCategory}, ${Tables.Businesses.Category})`, MediaId: sql<string | null>`case when ${Ads.ShownName} is null then ${Picture} else ${Ads.ShownMediaId} end` })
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
