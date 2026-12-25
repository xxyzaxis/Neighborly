import { eq, inArray, sql } from "drizzle-orm";

import { Db, Tables } from "@/server/db";
import { MonthlyCents } from "@/server/services/billing";

import { Ago, type Context } from "./context";

export async function Seed(Shared: Context) {
	const { People, Extras, Communities } = Shared;
	await Db.execute(sql`update "user" u set created_at = p.created_at from profiles p where p.user_id = u.id and u.id like 'demo-%'`);
	const [Organization] = await Db.insert(Tables.Organizations).values({ Name: "Správa domov Lipa", Slug: "sprava-domov-lipa", Kind: "property_manager", Description: "A fictional property manager that looks after two buildings in Lipová.", VerifiedAt: Ago(1500), CreatedAt: Ago(1700) }).returning();
	await Db.insert(Tables.Organizations).values({ Name: "Bytové družstvo Jaseň", Slug: "bytove-druzstvo-jasen", Kind: "association", Description: "A fictional housing association.", CreatedAt: Ago(70) });
	await Db.insert(Tables.OrganizationMembers).values([
		{ OrganizationId: Organization!.Id, UserId: People.lucia, Role: "owner" },
		{ OrganizationId: Organization!.Id, UserId: People.milan, Role: "admin" },
		{ OrganizationId: Organization!.Id, UserId: People.jozef, Role: "member" },
	]);
	await Db.update(Tables.Communities).set({ OrganizationId: Organization!.Id }).where(inArray(Tables.Communities.Id, [Communities.building, Communities.building2]));

	const Businesses = await Db.select({ Id: Tables.Businesses.Id, OwnerId: Tables.Businesses.OwnerId }).from(Tables.Businesses).where(eq(Tables.Businesses.OwnerId, People.eva)).limit(1);
	const Others = await Db.select({ Id: Tables.Businesses.Id }).from(Tables.Businesses).where(eq(Tables.Businesses.OwnerId, People.milan)).limit(1);
	const Taken = new Set((await Db.select({ Id: Tables.Subscriptions.BusinessId }).from(Tables.Subscriptions)).map((Row) => Row.Id));
	const Deals: { Values: typeof Tables.Subscriptions.$inferInsert; Months: number; Type: string; Target: string; IsFailing?: boolean }[] = [
		{ Values: { OrganizationId: Organization!.Id, Plan: "organization", Status: "active", BilledBy: People.lucia, CurrentPeriodEnd: Ago(-24 * 19) }, Months: 3, Type: "organization", Target: Organization!.Id },
		{ Values: { CommunityId: Communities.district, Plan: "plus", Status: "active", BilledBy: People.hana, CurrentPeriodEnd: Ago(-24 * 11) }, Months: 4, Type: "community", Target: Communities.district },
		{ Values: { CommunityId: Communities.parents, Plan: "pro", Status: "past_due", BilledBy: People.zuzana, CurrentPeriodEnd: Ago(24 * 4) }, Months: 2, Type: "community", Target: Communities.parents, IsFailing: true },
		{ Values: { CommunityId: Communities.runners, Plan: "pro", Status: "canceled", BilledBy: People.adam, CurrentPeriodEnd: Ago(24 * 9) }, Months: 1, Type: "community", Target: Communities.runners },
		...Businesses.filter((Row) => !Taken.has(Row.Id)).map((Row) => ({ Values: { BusinessId: Row.Id, Plan: "business_pro", Status: "active" as const, CancelAtPeriodEnd: false, BilledBy: People.eva, CurrentPeriodEnd: Ago(-24 * 22) }, Months: 3, Type: "business", Target: Row.Id })),
		...Others.filter((Row) => !Taken.has(Row.Id)).map((Row) => ({ Values: { BusinessId: Row.Id, Plan: "business_pro", Status: "active" as const, CancelAtPeriodEnd: true, BilledBy: People.milan, CurrentPeriodEnd: Ago(-24 * 6) }, Months: 2, Type: "business", Target: Row.Id })),
	];
	for (const Deal of Deals) {
		const StartedAt = Ago(24 * 30.4 * Deal.Months + 20);
		const [Row] = await Db.insert(Tables.Subscriptions).values({ ...Deal.Values, CreatedAt: StartedAt, UpdatedAt: Deal.Values.Status === "canceled" ? Ago(24 * 9) : StartedAt }).onConflictDoNothing().returning();
		if (!Row) continue;
		const Cents = MonthlyCents(Row.Plan, "month");
		await Db.insert(Tables.Payments).values(Array.from({ length: Deal.Months }, (_Unused, Position) => ({ SubscriptionId: Row.Id, StripeInvoiceId: `demo_invoice_${Row.Id.slice(0, 8)}_${Position + 1}`, AmountCents: Cents, Status: "paid", CreatedAt: new Date(StartedAt.getTime() + Position * 30.4 * 86_400_000) })));
		if (Deal.IsFailing) await Db.insert(Tables.Payments).values({ SubscriptionId: Row.Id, StripeInvoiceId: `demo_invoice_${Row.Id.slice(0, 8)}_failed`, AmountCents: Cents, Status: "failed", CreatedAt: Ago(24 * 4) });
		const CommunityId = Deal.Type === "community" ? Deal.Target : null;
		await Db.insert(Tables.AuditLogs).values({ CommunityId, Action: "subscription.activated", TargetType: Deal.Type, TargetId: Deal.Target, Data: { Plan: Row.Plan, Interval: "month", Status: "active", MonthlyCents: Cents, PreviousMonthlyCents: 0 }, CreatedAt: StartedAt });
		if (Row.Status === "canceled") await Db.insert(Tables.AuditLogs).values({ CommunityId, Action: "subscription.canceled", TargetType: Deal.Type, TargetId: Deal.Target, Data: { Plan: Row.Plan, Interval: "month", Status: "canceled", MonthlyCents: 0, PreviousMonthlyCents: Cents }, CreatedAt: Ago(24 * 9) });
	}
	await Db.insert(Tables.WebhookEvents).values([
		{ Id: "evt_demo_1", Kind: "customer.subscription.updated", ProcessedAt: Ago(24 * 4), CreatedAt: Ago(24 * 4) },
		{ Id: "evt_demo_2", Kind: "invoice.payment_failed", ProcessedAt: Ago(24 * 4), CreatedAt: Ago(24 * 4) },
		{ Id: "evt_demo_3", Kind: "customer.subscription.deleted", ProcessedAt: Ago(24 * 9), CreatedAt: Ago(24 * 9) },
		{ Id: "evt_demo_4", Kind: "customer.subscription.created", ProcessedAt: Ago(24 * 12), Error: "refused: a second subscription sub_demo exists for the same community", CreatedAt: Ago(24 * 12) },
	]).onConflictDoNothing();

	await Db.insert(Tables.FeatureFlags).values([
		{ Key: "video_posts", Description: "Short videos in posts. Waiting for safe processing on the server.", Enabled: false },
		{ Key: "photo_albums", Description: "Shared photo albums after events.", Enabled: true, CommunityIds: [Communities.runners] },
	]).onConflictDoNothing();
	await Db.insert(Tables.SupportTickets).values([
		{ UserId: People.martin, Email: "martin@demo.neighborly.test", Topic: "account", Body: "I changed flats this month and want to leave my old building but keep my posts in the district. Do my posts disappear when I leave?", CreatedAt: Ago(9) },
		{ UserId: People.jozef, Email: "jozef@demo.neighborly.test", Topic: "other", Body: "Dobrý deň, upozornenie na schôdzu mi prišlo do telefónu aj e-mailom. Dá sa e-mail vypnúť a telefón nechať?", CreatedAt: Ago(31) },
		{ Email: "office@example.test", Topic: "organization", Body: "We are a town with 9,000 people and would like to use Neighborly for official notices. Who can we talk to about a contract?", CreatedAt: Ago(50) },
		{ UserId: People.nina, Email: "nina@demo.neighborly.test", Topic: "community", Body: "Our school shows up across the river. Can the point be moved?", Status: "closed", Reply: "Thank you for telling us. The community administrator can move the point under Manage, Appearance. We let Hana know and it is fixed now.", CreatedAt: Ago(200), ClosedAt: Ago(180) },
	]);
	await Db.insert(Tables.AmbassadorApplications).values([
		{ UserId: People.hana, Area: "Lipová", Motivation: "I already organize the spring cleanup and know most of the streets.", Status: "approved", DecidedAt: Ago(1200), CreatedAt: Ago(1260) },
		{ UserId: People.adam, Area: "Around the park", Motivation: "The running group brings together people who would never meet otherwise. I want to do the same for the new houses behind the park, starting with a breakfast in the courtyard.", CreatedAt: Ago(40) },
		{ UserId: People.nina, Area: "Dlhá ulica", Motivation: "Parents at school keep asking where to find neighbors. I can help them start.", Status: "approved", DecidedAt: Ago(700), CreatedAt: Ago(760) },
	]).onConflictDoNothing();
	await Db.update(Tables.Memberships).set({ InvitedBy: People.hana }).where(inArray(Tables.Memberships.UserId, Extras.slice(0, 14)));
	await Db.insert(Tables.AuditLogs).values([
		{ ActorId: People.admin, CommunityId: Communities.town, Action: "community.verified", TargetType: "community", TargetId: Communities.town, CreatedAt: Ago(2300) },
		{ ActorId: People.admin, Action: "organization.verified", TargetType: "organization", TargetId: Organization!.Id, Data: { Name: "Správa domov Lipa" }, CreatedAt: Ago(1500) },
		{ ActorId: People.admin, Action: "ambassador.approved", TargetType: "user", TargetId: People.hana, CreatedAt: Ago(1200) },
		{ ActorId: People.admin, Action: "flag.saved", TargetType: "flag", TargetId: "photo_albums", Data: { Enabled: true, Communities: ["tuesday-runners"] }, CreatedAt: Ago(300) },
		{ ActorId: People.lucia, CommunityId: Communities.building, Action: "organization.community_linked", TargetType: "organization", TargetId: Organization!.Id, Data: { Name: "Správa domov Lipa" }, CreatedAt: Ago(1690) },
	]);
}
