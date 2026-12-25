import "server-only";

import { asc, eq } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import { Audit } from "../audit";
import { Db, Tables } from "../db";
import { AppError } from "../errors";
import { RequirePlatform } from "../permissions";
import type { Viewer } from "../session";
import { RequireUnchanged, type Base } from "../versions";

const LoadFlag = cache(async (Key: string) => {
	const [Flag] = await Db.select().from(Tables.FeatureFlags).where(eq(Tables.FeatureFlags.Key, Key));
	return Flag ?? null;
});

export async function IsEnabled(Key: string, CommunityId?: string | null) {
	const Flag = await LoadFlag(Key);
	if (!Flag?.Enabled) return false;
	return Flag.CommunityIds.length === 0 || (Boolean(CommunityId) && Flag.CommunityIds.includes(CommunityId!));
}

export async function ListFlags(Actor: Viewer) {
	RequirePlatform(Actor, "admin");
	const [Flags, Names] = await Promise.all([Db.select().from(Tables.FeatureFlags).orderBy(asc(Tables.FeatureFlags.Key)), Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Slug: Tables.Communities.Slug }).from(Tables.Communities)]);
	const ById = new Map(Names.map((Row) => [Row.Id, Row]));
	return Flags.map((Flag) => ({ Key: Flag.Key, Description: Flag.Description, Enabled: Flag.Enabled, UpdatedAt: Flag.UpdatedAt, Communities: Flag.CommunityIds.flatMap((Id) => ById.get(Id) ?? []) }));
}

const FlagSchema = z.object({
	Key: z.string().trim().regex(/^[a-z][a-z0-9_]{2,39}$/, "Use 3 to 40 lowercase letters, numbers, and underscores."),
	Description: z.string().trim().min(5, "Say what this flag controls.").max(200),
	Enabled: z.boolean(),
	Slugs: z.array(z.string().trim().min(1)).max(100),
});

export async function SaveFlag(Actor: Viewer, Input: z.input<typeof FlagSchema>, Before?: Base) {
	RequirePlatform(Actor, "admin");
	const Values = FlagSchema.parse(Input);
	const Rows = await Db.select({ Id: Tables.Communities.Id, Slug: Tables.Communities.Slug }).from(Tables.Communities);
	const CommunityIds = [...new Set(Values.Slugs)].map((Slug) => {
		const Found = Rows.find((Row) => Row.Slug === Slug);
		if (!Found) throw new AppError("There is no community with the address {slug}.", "invalid", "Slugs", { slug: Slug });
		return Found.Id;
	});
	await Db.transaction(async (Connection) => {
		const [Current] = await Connection.select().from(Tables.FeatureFlags).where(eq(Tables.FeatureFlags.Key, Values.Key)).for("update");
		const IsNew = Before !== undefined && !("Enabled" in Before);
		if (Current && IsNew) throw new AppError("A flag with this key already exists. Edit it instead.", "conflict", "Key");
		if (Before && !IsNew && !Current) throw new AppError("Someone deleted this flag in the meantime.", "conflict");
		if (Current) RequireUnchanged(Before, { Description: Current.Description, Enabled: Current.Enabled, Slugs: Rows.filter((Row) => Current.CommunityIds.includes(Row.Id)).map((Row) => Row.Slug).sort() });
		const Stored = { Description: Values.Description, Enabled: Values.Enabled, CommunityIds, UpdatedAt: new Date() };
		await Connection.insert(Tables.FeatureFlags).values({ Key: Values.Key, ...Stored }).onConflictDoUpdate({ target: Tables.FeatureFlags.Key, set: Stored });
		await Audit(Actor.Id, "flag.saved", { TargetType: "flag", TargetId: Values.Key, Data: { Enabled: Values.Enabled, Communities: Values.Slugs } }, Connection);
	});
}

export async function DeleteFlag(Actor: Viewer, Key: string) {
	RequirePlatform(Actor, "admin");
	const Removed = await Db.delete(Tables.FeatureFlags).where(eq(Tables.FeatureFlags.Key, Key)).returning();
	if (Removed.length === 0) throw new AppError("Not found.", "not_found");
	await Audit(Actor.Id, "flag.deleted", { TargetType: "flag", TargetId: Key });
}
