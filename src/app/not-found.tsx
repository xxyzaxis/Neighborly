import { MapPinOff } from "lucide-react";

import { GetT } from "@/server/i18n";
import { LinkButton } from "@/ui/button";
import { Empty } from "@/ui/display";

export default async function NotFound() {
	const T = await GetT();
	return (
		<main className="flex min-h-[70dvh] items-center justify-center">
			<Empty Icon={<MapPinOff />} Title={T("We could not find that")} Text={T("It may have been removed, or it belongs to a community you have not joined.")} Action={<LinkButton Kind="primary" href="/home">{T("Go home")}</LinkButton>} />
		</main>
	);
}
