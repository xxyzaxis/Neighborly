import { Lock } from "lucide-react";
import Link from "next/link";

import { LangOf } from "@/features/feed/text";
import { CommunityKinds } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import type { CommunityCard } from "@/server/services/communities";
import { VerifiedMark } from "@/ui/display";

import { JoinButton } from "./join-button";
import { FormatDistance, KindIcon } from "./labels";

export async function CommunityRow(Props: { Community: CommunityCard & { Status: "pending" | "active" | "banned" | null; Distance: number | null } }) {
	const T = await GetT();
	const { Community } = Props;
	return (
		<li className="flex items-start gap-3.5 py-4">
			<span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-sunken text-muted"><KindIcon Kind={Community.Kind} className="size-[18px]" /></span>
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
					<div className="min-w-0">
						<h3 className="font-semibold wrap-anywhere"><Link href={`/c/${Community.Slug}`} className="hover:underline">{Community.Name}</Link>{Community.IsOfficial && <> <VerifiedMark Label={T("Official community")} /></>}</h3>
						<p className="text-sm text-muted">{[T(CommunityKinds[Community.Kind]), Community.Distance === null ? Community.PlaceName : FormatDistance(T, Community.Distance), T.Count(Community.Members, "{n} member", "{n} members")].filter(Boolean).join(" · ")}{Community.Privacy === "private" && <> · <span className="inline-flex items-center gap-1"><Lock className="size-3" aria-hidden />{T("Private")}</span></>}</p>
					</div>
					{Community.Status !== "active" && Community.Status !== "banned" && <JoinButton CommunityId={Community.Id} Slug={Community.Slug} Name={Community.Name} Kind={Community.Kind} IsPublic={Community.Privacy === "public"} Status={Community.Status} />}
				</div>
				{Community.Description && <p lang={LangOf(Community.Description, T.Language)} className="mt-1 line-clamp-2 max-w-prose text-sm">{Community.Description}</p>}
			</div>
		</li>
	);
}
