"use client";

import { useT } from "@/i18n/client";
import { LinkButton } from "@/ui/button";
import { Notice } from "@/ui/display";
import { Field, Select } from "@/ui/form";
import { InCommunity } from "@/ui/shell/place";

export type PostingLimit = "restricted" | "unverified" | null;
export type WriterCommunity = { Id: string; Name: string; Slug: string; Limit?: PostingLimit };

export function LimitNotice(Props: { Community: Omit<WriterCommunity, "Id"> }) {
	const T = useT();
	const { Name, Slug, Limit } = Props.Community;
	if (!Limit) return null;
	return (
		<Notice Tone="amber" Action={Limit === "restricted" ? <LinkButton Size="sm" href="/settings/appeals">{T("See the reason")}</LinkButton> : <LinkButton Size="sm" href={`/c/${Slug}`}>{T("Open community page")}</LinkButton>}>
			{Limit === "restricted" ? T("You cannot post in {name} right now. Choose another community, or read the reason and appeal.", { name: Name }) : T("Only verified residents can post in {name}. The community page says how to get verified.", { name: Name })}
		</Notice>
	);
}

export function CommunityField(Props: { Communities: WriterCommunity[]; Value: string; OnChange: (Id: string) => void }) {
	const T = useT();
	const Chosen = Props.Communities.find((Community) => Community.Id === Props.Value);
	return (
		<>
			<InCommunity Id={Props.Value} OnChoose={Props.OnChange} />
			{Props.Communities.length > 1 && (
				<Field Label={T("Where to share it")} Hint={T("Only members of this community will see it.")}>
					<Select value={Props.Value} onChange={(Event) => Props.OnChange(Event.target.value)}>
						{Props.Communities.map((Community) => <option key={Community.Id} value={Community.Id}>{Community.Limit ? T("{name} (you cannot post here now)", { name: Community.Name }) : Community.Name}</option>)}
					</Select>
				</Field>
			)}
			{Chosen && <LimitNotice Community={Chosen} />}
		</>
	);
}

export function HasLimit(Communities: WriterCommunity[], Id: string) {
	return Boolean(Communities.find((Community) => Community.Id === Id)?.Limit);
}
