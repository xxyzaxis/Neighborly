const Store = new Map<string, string>();

export async function headers() {
	return new Headers();
}

export async function cookies() {
	return {
		get: (Name: string) => (Store.has(Name) ? { name: Name, value: Store.get(Name)! } : undefined),
		set: (Name: string, Value: string) => void Store.set(Name, Value),
		delete: (Name: string) => void Store.delete(Name),
	};
}
