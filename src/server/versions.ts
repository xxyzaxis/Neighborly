import "server-only";

import { createHash } from "node:crypto";

import { AppError } from "./errors";

export function VersionOf(State: unknown) {
	return createHash("sha256").update(JSON.stringify(State)).digest("base64url").slice(0, 16);
}

export function RequireVersion(Seen: string | undefined, Current: Record<string, unknown>) {
	const Version = VersionOf(Current);
	if (Seen === undefined || Seen === Version) return;
	throw new AppError("Someone changed this while you had it open. Your version is not saved yet.", "changed", undefined, undefined, { Version, Current });
}

function Canonical(Value: unknown): unknown {
	if (Value instanceof Date) return Value.toISOString();
	if (Array.isArray(Value)) return Value.map(Canonical);
	if (Value === null || typeof Value !== "object") return Value ?? null;
	return Object.fromEntries(Object.entries(Value).sort(([First], [Second]) => First.localeCompare(Second)).map(([Key, Item]) => [Key, Canonical(Item)]));
}

export function RequireUnchanged(Base: Record<string, unknown> | undefined, Current: Record<string, unknown>) {
	if (!Base) return;
	const IsSame = Object.keys(Current).every((Key) => !(Key in Base) || JSON.stringify(Canonical(Base[Key])) === JSON.stringify(Canonical(Current[Key])));
	if (!IsSame) throw new AppError("Someone changed this while you had it open. Your version is not saved yet.", "changed", undefined, undefined, { Current });
}

export type Base = Record<string, unknown>;
