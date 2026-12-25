import "server-only";

import { constants } from "node:fs";
import { access, mkdir, readFile, rm, statfs, writeFile } from "node:fs/promises";
import path from "node:path";

import { Env } from "./env";

export async function SaveFile(Key: string, Body: Uint8Array) {
	const Target = path.join(Env.STORAGE_DIR, Key);
	await mkdir(path.dirname(Target), { recursive: true });
	await writeFile(Target, Body);
}

export async function LoadFile(Key: string): Promise<Buffer> {
	return readFile(path.join(Env.STORAGE_DIR, Key));
}

export async function RemoveFiles(Keys: string[]) {
	for (const Key of Keys) await rm(path.join(Env.STORAGE_DIR, Key), { force: true });
}

export async function CheckStorage() {
	await mkdir(Env.STORAGE_DIR, { recursive: true });
	await access(Env.STORAGE_DIR, constants.W_OK);
	const Space = await statfs(Env.STORAGE_DIR);
	return { FreeBytes: Space.bavail * Space.bsize, TotalBytes: Space.blocks * Space.bsize };
}
