import "server-only";

type Entry = { Until: number; Value: Promise<unknown> };

const Shared = globalThis as unknown as { NeighborlyCache?: Map<string, Entry> };
const Store = (Shared.NeighborlyCache ??= new Map());

export function Cached<Value>(Key: string, Work: () => Promise<Value>, Seconds = 300): Promise<Value> {
	const Known = Store.get(Key);
	if (Known && Known.Until > Date.now()) return Known.Value as Promise<Value>;
	if (Store.size >= 500) for (const [Name, Item] of Store) if (Item.Until <= Date.now() || Store.size >= 500) Store.delete(Name);
	const Fresh: Entry = { Until: Date.now() + Math.min(Seconds, 300) * 1000, Value: Work() };
	Store.set(Key, Fresh);
	Fresh.Value.catch(() => Store.get(Key) === Fresh && Store.delete(Key));
	return Fresh.Value as Promise<Value>;
}

export function ForgetCached() {
	Store.clear();
}
