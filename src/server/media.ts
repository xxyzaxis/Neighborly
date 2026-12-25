import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, inArray } from "drizzle-orm";
import sharp from "sharp";

import { Db, Tables, type Executor } from "./db";
import { Env } from "./env";
import { AppError } from "./errors";
import { FindMembership } from "./permissions";
import { RateLimit } from "./ratelimit";
import type { Viewer } from "./session";

export async function StoreImage(Actor: Viewer, File: File) {
	await RateLimit(`upload:${Actor.Id}`, 80, 3600);
	if (File.size > 15 * 1024 * 1024) throw new AppError("That image is larger than 15 MB. Choose a smaller one.");
	const Input = Buffer.from(await File.arrayBuffer());
	const Decoded = await sharp(Input, { limitInputPixels: 60_000_000, failOn: "error" }).metadata().catch(() => null);
	if (!Decoded || !["jpeg", "png", "webp", "heif", "gif"].includes(Decoded.format ?? "")) throw new AppError("That file is not a supported image. Use JPG, PNG, WebP, or GIF.");
	const Output = await sharp(Input, { limitInputPixels: 60_000_000 }).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }).catch(() => {
		throw new AppError("That image could not be read. Try exporting it as JPG.");
	});
	const Id = crypto.randomUUID();
	const Key = `${Id.slice(0, 2)}/${Id}.webp`;
	const Target = path.join(Env.STORAGE_DIR, Key);
	await mkdir(path.dirname(Target), { recursive: true });
	await writeFile(Target, Output.data);
	await Db.insert(Tables.Media).values({ Id, OwnerId: Actor.Id, Key, Mime: "image/webp", Width: Output.info.width, Height: Output.info.height, Bytes: Output.info.size });
	return { Id, Width: Output.info.width, Height: Output.info.height };
}

export async function AttachMedia(Actor: Viewer, MediaIds: string[], Scope: "public" | "community" | "conversation", ScopeId: string | null, Connection: Executor = Db) {
	if (MediaIds.length === 0) return;
	const Owned = await Connection.select().from(Tables.Media).where(and(inArray(Tables.Media.Id, MediaIds), eq(Tables.Media.OwnerId, Actor.Id)));
	const IsUsable = (Item: (typeof Owned)[number]) => Item.Scope === "private" || (Item.Scope === Scope && Item.ScopeId === ScopeId);
	if (Owned.length !== new Set(MediaIds).size || !Owned.every(IsUsable)) throw new AppError("One of the images is no longer available. Add it again.");
	await Connection.update(Tables.Media).set({ Scope, ScopeId }).where(inArray(Tables.Media.Id, MediaIds));
}

export async function ReadMedia(Id: string, Reader: Viewer | null, Width: number | null) {
	const [Item] = await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, Id));
	if (!Item || !(await CanRead(Item, Reader))) return null;
	const Original = path.join(Env.STORAGE_DIR, Item.Key);
	if (!Width || (Item.Width ?? 0) <= Width) return { Body: await readFile(Original), Item };
	const Variant = Original.replace(/\.webp$/, `-${Width}.webp`);
	const Existing = await readFile(Variant).catch(() => null);
	if (Existing) return { Body: Existing, Item };
	const Body = await sharp(Original).resize(Width).webp({ quality: 78 }).toBuffer();
	await writeFile(Variant, Body);
	return { Body, Item };
}

async function CanRead(Item: typeof Tables.Media.$inferSelect, Reader: Viewer | null) {
	if (Item.Scope === "public") return true;
	if (!Reader) return false;
	if (Item.OwnerId === Reader.Id) return true;
	if (Item.Scope === "community" && Item.ScopeId) return (await FindMembership(Reader.Id, Item.ScopeId))?.Membership.Status === "active";
	if (Item.Scope === "conversation" && Item.ScopeId) {
		const [Row] = await Db.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, Item.ScopeId), eq(Tables.ConversationMembers.UserId, Reader.Id)));
		return Boolean(Row);
	}
	return Reader.PlatformRole === "admin";
}

export async function DeleteMediaFiles(Keys: string[]) {
	for (const Key of Keys) for (const Suffix of ["", "-160", "-480", "-960", "-1600"]) await rm(path.join(Env.STORAGE_DIR, Key.replace(/\.webp$/, `${Suffix}.webp`)), { force: true });
}

