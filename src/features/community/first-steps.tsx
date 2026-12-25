import Link from "next/link";

import { GetT } from "@/server/i18n";
import { GetFirstSteps } from "@/server/services/community-analytics";
import type { Viewer } from "@/server/session";

import { InviteButton } from "./invite-tools";

export async function FirstSteps(Props: { Viewer: Viewer; CommunityIds: string[] }) {
	const [T, Data] = await Promise.all([GetT(), GetFirstSteps(Props.Viewer, Props.CommunityIds)]);
	if (!Data) return null;
	const Root = `/c/${Data.Slug}/manage`;
	const Steps = { description: { Label: T("Describe the community"), Href: `${Root}/settings` }, rules: { Label: T("Write down the rules"), Href: `${Root}/settings#rules` }, welcome: { Label: T("Reply to a new member"), Href: `/c/${Data.Slug}` }, helper: { Label: T("Find a second person to help you"), Href: `${Root}/members` }, announcement: { Label: T("Publish the first announcement"), Href: `/create?kind=announcement&community=${Data.Id}` }, event: { Label: T("Plan the first event"), Href: `/events/new?community=${Data.Id}` }, invite: null, neighbors: null };
	const Next = Data.Next && Steps[Data.Next];
	return (
		<section aria-labelledby="first-steps" className="rounded-lg border border-line bg-surface px-4 py-3.5">
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
				<div className="min-w-0">
					<h2 id="first-steps" className="text-base">{T("{n} of 10 neighbors in {name}", { n: Data.Members, name: Data.Name })}</h2>
					<p className="text-sm text-muted">{T("Communities come alive with about ten people. Invite the next one.")}</p>
				</div>
				<InviteButton CommunityId={Data.Id} Name={Data.Name} />
			</div>
			<span aria-hidden className="mt-3 grid grid-cols-10 gap-1">{Array.from({ length: 10 }, (_Unused, Position) => <span key={Position} className={Position < Data.Members ? "h-1.5 rounded-sm bg-brand" : "h-1.5 rounded-sm bg-sunken"} />)}</span>
			{Next && <p className="mt-2.5 text-sm">{T("Next step")}: <Link href={Next.Href} className="inline-flex min-h-8 items-center font-medium text-brand-ink underline underline-offset-2">{Next.Label}</Link></p>}
		</section>
	);
}
