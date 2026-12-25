export function CleanCode(Value: string) {
	return Value.normalize("NFKD").replace(/^.*\/join\//i, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
}
