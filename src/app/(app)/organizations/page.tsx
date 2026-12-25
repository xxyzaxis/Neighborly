import { Building2, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { OrganizationKinds, type OrganizationKind } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListMyOrganizations } from "@/server/services/organizations";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Empty, PageHeader, VerifiedMark } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Organizations") };
}

export default async function OrganizationsPage() {
	const Viewer = await RequirePageViewer();
	const [T, Mine] = await Promise.all([GetT(), ListMyOrganizations(Viewer)]);
	const New = <LinkButton href="/organizations/new" Kind="primary" Icon={<Plus />}>{T("New organization")}</LinkButton>;
	return (
		<div className="max-w-3xl">
			<PageHeader Title={T("Organizations")} Description={T("For property managers, housing associations, and towns that look after several communities.")} Actions={Mine.length > 0 && New} />
			{Mine.length === 0 ? (
				<Empty Icon={<Building2 />} Title={T("Bring your communities together")} Text={T("Create an organization, link the communities you own, and see what needs attention in one place.")} Action={New} />
			) : (
				<ul className="divide-y divide-line border-y border-line">
					{Mine.map((Item) => (
						<li key={Item.Id}>
							<Link href={`/organizations/${Item.Slug}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-3.5 hover:bg-hover">
								<Avatar Name={Item.Name} IsSquare />
								<span className="min-w-0 flex-1">
									<span className="block truncate font-semibold">{Item.Name} {Item.IsVerified && <VerifiedMark Label={T("Verified organization")} />}</span>
									<span className="block text-sm text-muted">{T(OrganizationKinds[Item.Kind as OrganizationKind] ?? "Something else")} · {T.Count(Item.CommunityCount, "{n} community", "{n} communities")}</span>
								</span>
								<ChevronRight className="size-4 text-muted" aria-hidden />
							</Link>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
