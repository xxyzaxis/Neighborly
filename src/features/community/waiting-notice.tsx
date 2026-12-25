import { Hourglass, MailCheck } from "lucide-react";
import Link from "next/link";

import { ResendConfirm } from "@/features/account/confirm-email";
import { GetT } from "@/server/i18n";
import { ListMine } from "@/server/services/communities";
import type { Viewer } from "@/server/session";
import { Notice } from "@/ui/display";

export async function WaitingNotice(Props: { Viewer: Viewer }) {
	const [T, Mine] = await Promise.all([GetT(), ListMine(Props.Viewer)]);
	const Waiting = Mine.filter((Item) => Item.Status === "pending");
	const Ready = Waiting.filter((Item) => Item.AwaitsEmail);
	const Names = (Items: typeof Mine) => Items.slice(0, 3).map((Item, Position) => <span key={Item.Id}>{Position > 0 && ", "}<Link href={`/c/${Item.Slug}`} className="font-medium text-ink underline underline-offset-2">{Item.Name}</Link></span>);
	if (Waiting.length === 0) return null;
	return Ready.length > 0
		? <Notice Tone="amber" Icon={<MailCheck />} Title={T("One step left: confirm your email")} Action={<ResendConfirm />}>{T("Open the link we sent you and you are in:")} {Names(Ready)}</Notice>
		: <Notice Tone="brand" Icon={<Hourglass />} Title={T("Your request is with the administrators")}>{Names(Waiting)}. {T("We will let you know as soon as they answer.")}</Notice>;
}
