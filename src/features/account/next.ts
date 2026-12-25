export function SafeNext(Value: unknown, Fallback = "/home") {
	if (typeof Value !== "string" || Value.length > 500 || !/^\/(?![/\\])/.test(Value) || /[\\\p{Cc}]/u.test(Value)) return Fallback;
	const Target = new URL(Value, "http://internal.invalid");
	if (Target.host !== "internal.invalid" || /^\/(?:api|login|register|forgot|reset|verify|onboarding)(?:\/|$)/.test(Target.pathname)) return Fallback;
	return Target.pathname + Target.search + Target.hash;
}

export function WithNext(Path: string, Next: string) {
	return Next === "/home" ? Path : `${Path}?next=${encodeURIComponent(Next)}`;
}
