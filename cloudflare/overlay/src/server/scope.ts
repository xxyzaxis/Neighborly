import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

export type Answer = { Fields: [string, number][]; Rows: (string | null)[][]; Command: string; Count: number | null; Error: ({ message: string } & Record<string, unknown>) | null };
export type Session = {
	Query: (Text: string, Values: (string | null | Uint8Array)[], Ticket: string | null, IsNested: boolean) => Promise<Answer>;
	Acquire: () => Promise<string>;
	Release: (Ticket: string) => Promise<void>;
	LoadFile: (Key: string) => Promise<Uint8Array | null>;
	SaveFile: (Key: string, Body: Uint8Array) => Promise<boolean>;
	RemoveFiles: (Keys: string[]) => Promise<void>;
	Measure: () => Promise<{ FreeBytes: number; TotalBytes: number }>;
};
export type Scope = {
	CopyId: string | null;
	Session: Session | null;
	Picture: string | null;
	ShareToken: string | null;
	Prepare: () => Promise<"ready" | "busy">;
	Convert: (Input: Uint8Array) => Promise<{ Body: Uint8Array; Width: number; Height: number } | null>;
};

const Shared = globalThis as unknown as { NeighborlyScopes?: AsyncLocalStorage<Scope> };
const Scopes = (Shared.NeighborlyScopes ??= new AsyncLocalStorage());

export function CurrentScope() {
	const Found = Scopes.getStore();
	if (!Found) throw new Error("This ran outside a visit to a demo copy.");
	return Found;
}

export function CurrentSession() {
	const { Session } = CurrentScope();
	if (!Session) throw new Error("There is no demo copy for this visit.");
	return Session;
}
