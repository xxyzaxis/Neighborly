import { Sparkles } from "lucide-react";

import type { Translate } from "@/i18n";
import { LinkButton } from "@/ui/button";
import { Notice } from "@/ui/display";

export function UpgradeNotice(Props: { Slug: string; Title: string; Text: string; T: Translate }) {
	return <div data-purchase><Notice Tone="brand" Icon={<Sparkles aria-hidden />} Title={Props.Title} Action={<LinkButton href={`/directory/${Props.Slug}/manage/billing`} Size="sm">{Props.T("See Business Pro")}</LinkButton>}>{Props.Text}</Notice></div>;
}
