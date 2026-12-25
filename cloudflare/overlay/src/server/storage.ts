import "server-only";

import SeedPictures from "./pictures.json";
import { CurrentScope, CurrentSession } from "./scope";

const Known = new Set<string>(SeedPictures);

export async function SaveFile(Key: string, Body: Uint8Array) {
	if (!(await CurrentSession().SaveFile(Key, new Uint8Array(Body)))) throw new Error("This demo copy has no room for more files.");
}

export async function LoadFile(Key: string): Promise<Buffer> {
	if (Known.has(Key)) {
		CurrentScope().Picture = Key;
		return Buffer.alloc(0);
	}
	const Found = await CurrentSession().LoadFile(Key);
	if (!Found) throw new Error("This file does not exist.");
	return Buffer.from(Found.buffer, Found.byteOffset, Found.byteLength);
}

export async function RemoveFiles(Keys: string[]) {
	await CurrentSession().RemoveFiles(Keys.filter((Key) => !Known.has(Key)));
}

export async function CheckStorage() {
	return CurrentSession().Measure();
}
