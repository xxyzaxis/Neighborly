import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";

import { Db, Tables, type Executor } from "./db";
import { Env } from "./env";
import { AppError } from "./errors";
import { FindMembership, NotBlocked, ReachesEntrance } from "./permissions";
import { RateLimit } from "./ratelimit";
import type { Viewer } from "./session";

export async function StoreImage(Actor: Viewer, File: File) {
	await RateLimit(`upload:${Actor.Id}`, 80, 3600);
	if (File.size === 0) throw new AppError("That file is empty. If the photo is still in the cloud, download it to your device first.");
	if (File.size > 15 * 1024 * 1024) throw new AppError("That image is larger than 15 MB. Choose a smaller one.");
	const Input = Buffer.from(await File.arrayBuffer());
	const Decoded = await sharp(Input, { limitInputPixels: false, failOn: "error" }).metadata().catch(() => null);
	if (!Decoded || !["jpeg", "png", "webp", "heif", "gif"].includes(Decoded.format ?? "")) throw new AppError("That file is not a supported image. Use JPG, PNG, WebP, or GIF.");
	const Pixels = Decoded.width * Decoded.height;
	if (Pixels > 60_000_000) throw new AppError("That photo has {n} megapixels, and the most we can take is 60. Make it smaller first.", "invalid", undefined, { n: Math.round(Pixels / 1_000_000) });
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

export async function StoreDocument(Actor: Viewer, File: File) {
	const Seats = await Db.$count(Tables.Memberships, and(eq(Tables.Memberships.UserId, Actor.Id), eq(Tables.Memberships.Status, "active"), inArray(Tables.Memberships.Role, ["moderator", "admin", "owner"])));
	if (Seats === 0) throw new AppError("Only the people who run a community can add documents.", "forbidden");
	await RateLimit(`upload:${Actor.Id}`, 80, 3600);
	if (File.size > 10 * 1024 * 1024) throw new AppError("That document is larger than 10 MB. Choose a smaller one.");
	const Body = Buffer.from(await File.arrayBuffer());
	if (Body.subarray(0, 5).toString("latin1") !== "%PDF-" || !Body.subarray(-2048).includes("%%EOF")) throw new AppError("That file is not a PDF document, or it is damaged.");
	const Name = `${File.name.normalize("NFC").replace(/^.*[\\/]/, "").replace(/\.pdf$/i, "").replace(/[\p{C}"<>|*?:]/gu, "").trim().slice(0, 100) || "document"}.pdf`;
	const Id = crypto.randomUUID();
	const Key = `${Id.slice(0, 2)}/${Id}.pdf`;
	const Target = path.join(Env.STORAGE_DIR, Key);
	await mkdir(path.dirname(Target), { recursive: true });
	await writeFile(Target, Body);
	await Db.insert(Tables.Media).values({ Id, OwnerId: Actor.Id, Key, Mime: "application/pdf", Name, Bytes: Body.length });
	return { Id, Name, Bytes: Body.length };
}

export async function AttachMedia(Actor: Viewer, MediaIds: string[], Scope: "public" | "community" | "conversation", ScopeId: string | null, Connection: Executor = Db, IsDocument = false) {
	if (MediaIds.length === 0) return;
	const Owned = await Connection.select().from(Tables.Media).where(and(inArray(Tables.Media.Id, MediaIds), eq(Tables.Media.OwnerId, Actor.Id)));
	const IsUsable = (Item: (typeof Owned)[number]) => (Item.Mime === "application/pdf") === IsDocument && (Item.Scope === "private" || (Item.Scope === Scope && Item.ScopeId === ScopeId));
	if (Owned.length !== new Set(MediaIds).size || !Owned.every(IsUsable)) throw new AppError(IsDocument ? "One of the documents is no longer available. Add it again." : "One of the images is no longer available. Add it again.");
	await Connection.update(Tables.Media).set({ Scope, ScopeId }).where(inArray(Tables.Media.Id, MediaIds));
}

export async function ReadMedia(Id: string, Reader: Viewer | null, Width: number | null) {
	const [Item] = await Db.select().from(Tables.Media).where(eq(Tables.Media.Id, Id));
	if (!Item || !Item.Mime.startsWith("image/") || !(await CanRead(Item, Reader))) return null;
	const Original = path.join(Env.STORAGE_DIR, Item.Key);
	if (!Width || (Item.Width ?? 0) <= Width) return { Body: await readFile(Original), Item };
	const Variant = Original.replace(/\.webp$/, `-${Width}.webp`);
	const Existing = await readFile(Variant).catch(() => null);
	if (Existing) return { Body: Existing, Item };
	const Body = await sharp(Original).resize(Width).webp({ quality: 78 }).toBuffer();
	await writeFile(Variant, Body);
	return { Body, Item };
}

export async function ReadDocument(Id: string, Reader: Viewer | null) {
	const [Item] = await Db.select().from(Tables.Media).where(and(eq(Tables.Media.Id, Id), eq(Tables.Media.Mime, "application/pdf")));
	if (!Item || !Reader) return null;
	if (Item.OwnerId !== Reader.Id) {
		const Found = await Db.execute(sql`
			select 1 from post_documents d join posts on posts.id = d.post_id join communities c on c.id = posts.community_id join memberships m on m.community_id = posts.community_id and m.user_id = ${Reader.Id} and m.status = 'active'
			where d.media_id = ${Id} and c.deleted_at is null and posts.removed_at is null and posts.deleted_at is null and (posts.publish_at <= now() or m.role <> 'member') and (posts.is_official or ${NotBlocked(Reader.Id, sql`posts.author_id`)}) and ${ReachesEntrance(Reader.Id)} limit 1`);
		if (Found.rows.length === 0) return null;
	}
	return { Body: await readFile(path.join(Env.STORAGE_DIR, Item.Key)), Name: Item.Name };
}

async function CanRead(Item: typeof Tables.Media.$inferSelect, Reader: Viewer | null) {
	if (Item.Scope === "public") return true;
	if (!Reader) return false;
	if (Item.OwnerId === Reader.Id) return true;
	if (await IsReported(Item.Id, Reader.Id)) return true;
	if (Item.Scope === "community" && !Item.ScopeId) return Reader.PlatformRole !== "user" || (await IsAcquainted(Reader.Id, Item));
	if ((Reader.PlatformRole === "moderator" || Reader.PlatformRole === "admin") && (await IsEscalated(Item.Id))) return true;
	if (Item.Scope === "community" && Item.ScopeId) {
		if ((await FindMembership(Reader.Id, Item.ScopeId))?.Membership.Status !== "active") return IsInReadablePost(Item.Id, Reader.Id);
		const Hidden = await Db.execute(sql`select 1 from post_media x join posts on posts.id = x.post_id where x.media_id = ${Item.Id} and not ${ReachesEntrance(Reader.Id)} limit 1`);
		return Hidden.rows.length === 0;
	}
	if (Item.Scope === "conversation" && Item.ScopeId) {
		const [Row] = await Db.select().from(Tables.ConversationMembers).where(and(eq(Tables.ConversationMembers.ConversationId, Item.ScopeId), eq(Tables.ConversationMembers.UserId, Reader.Id)));
		return Boolean(Row);
	}
	return Reader.PlatformRole === "admin";
}

async function IsAcquainted(ReaderId: string, Photo: typeof Tables.Media.$inferSelect) {
	const Found = await Db.execute(sql`
		select 1 where exists (select 1 from "user" u where u.id = ${Photo.OwnerId} and u.image = ${Photo.Id}::text) and (
			exists (select 1 from memberships a join memberships b on b.community_id = a.community_id and b.user_id = ${Photo.OwnerId} join communities c on c.id = a.community_id and c.deleted_at is null
				where a.user_id = ${ReaderId} and a.status = 'active' and (b.status = 'active' or (b.status = 'pending' and a.role <> 'member')))
			or exists (select 1 from conversation_members a join conversation_members b on b.conversation_id = a.conversation_id and b.user_id = ${Photo.OwnerId} where a.user_id = ${ReaderId})
			or exists (select 1 from events e where e.organizer_id = ${Photo.OwnerId} and e.visibility = 'public' and not e.is_official and e.removed_at is null and ${NotBlocked(ReaderId, sql`e.organizer_id`)})
			or exists (select 1 from business_reviews r join businesses b on b.id = r.business_id where r.author_id = ${Photo.OwnerId} and r.removed_at is null and b.removed_at is null and ${NotBlocked(ReaderId, sql`r.author_id`)})
		)`);
	return Found.rows.length > 0;
}

async function IsInReadablePost(MediaId: string, ReaderId: string) {
	const Found = await Db.execute(sql`
		select 1 from post_media x join posts on posts.id = x.post_id join communities c on c.id = posts.community_id join memberships m on m.community_id = posts.community_id and m.user_id = ${ReaderId} and m.status = 'active'
		where x.media_id = ${MediaId} and posts.is_official and c.deleted_at is null and posts.removed_at is null and posts.deleted_at is null and (posts.publish_at <= now() or m.role <> 'member') and ${ReachesEntrance(ReaderId)} limit 1`);
	return Found.rows.length > 0;
}

async function IsReported(MediaId: string, ReaderId: string) {
	const Found = await Db.execute(sql`select 1 from reports r join memberships m on m.community_id = r.community_id and m.user_id = ${ReaderId} and m.status = 'active' and m.role <> 'member' where r.snapshot -> 'MediaIds' ? ${MediaId}::text and r.target_user_id is distinct from ${ReaderId} limit 1`);
	return Found.rows.length > 0;
}

async function IsEscalated(MediaId: string) {
	const Found = await Db.execute(sql`
		select 1 from reports r where r.snapshot -> 'MediaIds' ? ${MediaId}::text and (r.status = 'escalated' or (r.status = 'open' and (r.community_id is null or r.created_at < now() - interval '14 days'))
			or (r.status in ('resolved', 'dismissed') and (r.community_id is null or exists (select 1 from audit_logs a where a.action = 'platform.report_decided' and a.target_id = r.id::text)))) limit 1`);
	return Found.rows.length > 0;
}

export async function DeleteMediaFiles(Keys: string[]) {
	for (const Key of Keys) for (const Suffix of ["", "-160", "-480", "-960", "-1600"]) await rm(path.join(Env.STORAGE_DIR, Key.replace(/\.webp$/, `${Suffix}.webp`)), { force: true });
}

