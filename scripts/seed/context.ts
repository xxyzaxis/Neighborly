import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";

export type PersonKey = "lucia" | "martin" | "zuzana" | "jozef" | "eva" | "tomas" | "hana" | "peter" | "katarina" | "adam" | "nina" | "milan" | "admin";
export type CommunityKey = "district" | "building" | "building2" | "parents" | "runners" | "town";
export type Context = { People: Record<PersonKey, string>; Extras: string[]; Communities: Record<CommunityKey, string>; PlaceId: string };

export const Center = { Lat: 48.148, Lng: 17.171 };

export function Ago(Hours: number) {
	return new Date(Date.now() - Hours * 3_600_000);
}

export function At(DaysAhead: number, Hour: number, Minute = 0) {
	const Moment = new Date();
	Moment.setDate(Moment.getDate() + DaysAhead);
	Moment.setHours(Hour, Minute, 0, 0);
	return Moment;
}

export async function SeedImage(File: string, OwnerId: string, Scope: "public" | "community", ScopeId: string | null, Alt = "") {
	const Id = crypto.randomUUID();
	const Key = `${Id.slice(0, 2)}/${Id}.webp`;
	const Target = path.join(Env.STORAGE_DIR, Key);
	const Output = await sharp(path.join("scripts/seed/images", File)).resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
	await mkdir(path.dirname(Target), { recursive: true });
	await writeFile(Target, Output.data);
	await Db.insert(Tables.Media).values({ Id, OwnerId, Key, Mime: "image/webp", Width: Output.info.width, Height: Output.info.height, Bytes: Output.info.size, Alt, Scope, ScopeId });
	return Id;
}
