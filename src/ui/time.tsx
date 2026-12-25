import type { Language } from "@/i18n";

export function Locale(Language: Language) {
	return Language === "sk" ? "sk-SK" : "en-US";
}

export function FormatDate(Value: Date, Language: Language, Options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
	return new Intl.DateTimeFormat(Locale(Language), { timeZone: "Europe/Bratislava", ...Options }).format(Value);
}

export function FormatMonth(Value: Date, Language: Language) {
	const Text = FormatDate(Value, Language, Language === "sk" ? { day: "numeric", month: "long", year: "numeric" } : { month: "long", year: "numeric" });
	return Language === "sk" ? Text.replace(/^\d+\.\s*/, "") : Text;
}

export function FormatClock(Time: string, Language: Language) {
	if (Time === "24:00" || Time === "00:00") return Language === "sk" ? "24:00" : "12:00 AM";
	return FormatDate(new Date(`2026-01-01T${Time}:00Z`), Language, { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
}

export function FormatPrice(Cents: number, Language: Language, Currency = "EUR") {
	return new Intl.NumberFormat(Locale(Language), { style: "currency", currency: Currency, minimumFractionDigits: Cents % 100 === 0 ? 0 : 2 }).format(Cents / 100);
}

export function Ago(Props: { Value: Date; Language: Language; className?: string }) {
	const Seconds = Math.round((Props.Value.getTime() - Date.now()) / 1000);
	const Magnitude = Math.abs(Seconds);
	const Relative = new Intl.RelativeTimeFormat(Locale(Props.Language), { numeric: "auto", style: "short" });
	const Text = Magnitude < 45 ? Relative.format(0, "second") : Magnitude < 3600 ? Relative.format(Math.round(Seconds / 60), "minute") : Magnitude < 86_400 ? Relative.format(Math.round(Seconds / 3600), "hour") : Magnitude < 604_800 ? Relative.format(Math.round(Seconds / 86_400), "day") : FormatDate(Props.Value, Props.Language, { day: "numeric", month: "short", ...(Props.Value.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
	return <time suppressHydrationWarning dateTime={Props.Value.toISOString()} title={FormatDate(Props.Value, Props.Language, { dateStyle: "full", timeStyle: "short" })} className={Props.className}>{Text}</time>;
}
