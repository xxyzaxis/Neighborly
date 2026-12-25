import { Users } from "lucide-react";

import { GetT } from "@/server/i18n";
import { Notice } from "@/ui/display";

export async function SoleAdminNote(Props: { className?: string }) {
	const T = await GetT();
	return <Notice Icon={<Users aria-hidden />} className={Props.className} Title={T("One administrator is enough, two are better")}>{T("Nobody decides an appeal against their own decision. While there is only one administrator here, appeals go to Neighborly. With a second one you settle them yourselves, and someone can step in when you are away.")}</Notice>;
}
