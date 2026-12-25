import type { Translate } from "@/i18n";

export function ActionLabel(T: Translate, Kind: string) {
	const Known: Record<string, string> = { remove_content: T("Content removed"), restore_content: T("Content restored"), warn: T("Warning"), restrict: T("Posting restricted"), ban: T("Banned"), unban: T("Ban lifted"), suspend: T("Account suspended"), unsuspend: T("Suspension lifted"), lock: T("Discussion locked"), remove_member: T("Removed from the community") };
	return Known[Kind] ?? Kind;
}
