import { FlagEditor } from "@/features/platform/forms";
import { OpenPlatform } from "@/features/platform/guard";
import { Nothing } from "@/features/platform/parts";
import { ListFlags } from "@/server/services/flags";
import { Badge, PageHeader } from "@/ui/display";
import { FormatDate } from "@/ui/time";

export default async function FlagsPage() {
	const { Viewer, T } = await OpenPlatform("admin");
	const Flags = await ListFlags(Viewer);
	return (
		<div>
			<PageHeader Title={T("Feature flags")} Description={T("Turn something on for a few communities first. A flag that does not exist counts as off.")} Actions={<FlagEditor />} />
			{Flags.length === 0 ? <Nothing>{T("No flags yet.")}</Nothing> : (
				<ul className="divide-y divide-line border-y border-line">
					{Flags.map((Flag) => (
						<li key={Flag.Key} className="flex items-start gap-4 py-4">
							<div className="min-w-0 flex-1">
								<p className="flex flex-wrap items-center gap-2"><code className="font-mono text-sm font-medium break-all">{Flag.Key}</code>{Flag.Enabled ? <Badge Tone="brand">{Flag.Communities.length > 0 ? T.Count(Flag.Communities.length, "On for {n} community", "On for {n} communities") : T("On for everyone")}</Badge> : <Badge>{T("Off")}</Badge>}</p>
								<p className="mt-1">{Flag.Description}</p>
								<p className="text-sm text-muted">{Flag.Communities.length > 0 && `${Flag.Communities.map((Item) => Item.Name).join(", ")} · `}{T("Changed {date}", { date: FormatDate(Flag.UpdatedAt, T.Language) })}</p>
							</div>
							<FlagEditor Flag={{ Key: Flag.Key, Description: Flag.Description, Enabled: Flag.Enabled, Slugs: Flag.Communities.map((Item) => Item.Slug) }} />
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
