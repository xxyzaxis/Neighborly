import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { app } from "electron";

export type Saved = {
	Bounds: { x: number; y: number; width: number; height: number } | null;
	IsMaximized: boolean;
	KeepsRunning: boolean;
	HasSeenTray: boolean;
	CanLocate: boolean;
};

const Path = () => join(app.getPath("userData"), "desktop.json");
let Memory: Saved | null = null;

export function WriteAtomic(Target: string, Value: unknown) {
	mkdirSync(dirname(Target), { recursive: true });
	const Draft = `${Target}.${process.pid}.tmp`;
	writeFileSync(Draft, JSON.stringify(Value), { mode: 0o600 });
	renameSync(Draft, Target);
}

export function Read(): Saved {
	if (Memory) return Memory;
	Memory = { Bounds: null, IsMaximized: false, KeepsRunning: true, HasSeenTray: false, CanLocate: false };
	try {
		Object.assign(Memory, JSON.parse(readFileSync(Path(), "utf8")));
	} catch {
		return Memory;
	}
	return Memory;
}

export function Save(Change: Partial<Saved>) {
	Memory = { ...Read(), ...Change };
	try {
		WriteAtomic(Path(), Memory);
	} catch (Problem) {
		console.error(Problem);
	}
}
