import "server-only";

import { CurrentScope } from "./scope";

type Entry = { Until: number; Value: unknown };

const Store = new Map<string, Entry>();
const Prefix = () => `${CurrentScope().CopyId}:`;

export async function Cached<Value>(Key: string, Work: () => Promise<Value>, Seconds = 300): Promise<Value> {
	const Name = Prefix() + Key;
	const Known = Store.get(Name);
	if (Known && Known.Until > Date.now()) return Known.Value as Value;
	const Fresh = await Work();
	for (const [Other, Item] of Store) if (Item.Until <= Date.now() || Store.size >= 40) Store.delete(Other);
	Store.set(Name, { Until: Date.now() + Math.min(Seconds, 60) * 1000, Value: Fresh });
	return Fresh;
}

export function ForgetCached() {
	const Own = Prefix();
	for (const Name of Store.keys()) if (Name.startsWith(Own)) Store.delete(Name);
}
