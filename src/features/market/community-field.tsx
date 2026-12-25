"use client";

import { useT } from "@/i18n/client";
import { Field, Select } from "@/ui/form";
import { InCommunity } from "@/ui/shell/place";

export function CommunityField(Props: { Communities: { Id: string; Name: string }[]; Value: string; OnChange: (Id: string) => void }) {
	const T = useT();
	const Place = <InCommunity Id={Props.Value} OnChoose={Props.OnChange} />;
	if (Props.Communities.length < 2) return Place;
	return (
		<>
			{Place}
			<Field Label={T("Where to share it")} Hint={T("Only members of this community will see it.")}>
				<Select value={Props.Value} onChange={(Event) => Props.OnChange(Event.target.value)}>
					{Props.Communities.map((Community) => <option key={Community.Id} value={Community.Id}>{Community.Name}</option>)}
				</Select>
			</Field>
		</>
	);
}
