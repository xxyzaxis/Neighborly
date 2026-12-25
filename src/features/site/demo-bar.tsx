import { FlaskConical } from "lucide-react";

import { ShareAddress } from "@/server/copies";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";

import { ShareDemo } from "./share-demo";

export async function DemoBar() {
	if (!Env.PUBLIC_DEMO) return null;
	const [T, Address] = await Promise.all([GetT(), ShareAddress()]);
	return (
		<aside aria-label={T("Demo")} className="flex flex-wrap items-center gap-x-4 border-b border-line bg-amber-soft px-4 text-sm sm:px-6 lg:px-8">
			<p className="flex min-h-9 items-center gap-2"><FlaskConical className="size-4 shrink-0" aria-hidden /><span>{T("Private demo copy.")} <span className="max-md:hidden">{T("It is deleted 24 hours after you last use it.")}</span></span></p>
			<div className="ml-auto flex items-center gap-x-4">
				<a href={T.Language === "sk" ? "/sk/demo" : "/demo"} className="inline-flex min-h-9 items-center font-semibold underline underline-offset-2 pointer-coarse:min-h-11">{T("Switch person")}</a>
				{Address && <ShareDemo Address={Address} />}
			</div>
		</aside>
	);
}
