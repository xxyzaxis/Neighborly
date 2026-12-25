import type { Translate } from "@/i18n";

export function StatusNames(T: Translate): Record<string, { Label: string; Tone: "brand" | "amber" | "danger" | "neutral" }> {
	return {
		active: { Label: T("Active"), Tone: "brand" },
		trialing: { Label: T("Trial"), Tone: "neutral" },
		past_due: { Label: T("Payment failed"), Tone: "danger" },
		unpaid: { Label: T("Unpaid"), Tone: "danger" },
		canceled: { Label: T("Ended"), Tone: "neutral" },
		incomplete: { Label: T("Not finished"), Tone: "neutral" },
	};
}
