import type { Metadata } from "next";
import Link from "next/link";

import { HomeLabel, PrivacyLabel } from "@/features/community/labels";
import { LoadCommunity } from "@/features/community/load";
import { LangOf } from "@/features/feed/text";
import { Interests, Roles } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { ListCommunityMembers } from "@/server/services/members";
import { Avatar } from "@/ui/display";
import { FormatDate } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("About and rules")}, ${(await LoadCommunity((await Props.params).Slug)).Card.Name}` };
}

export default async function AboutPage(Props: PageProps) {
	const [{ Slug }, T] = await Promise.all([Props.params, GetT()]);
	const { Viewer, Card, Member } = await LoadCommunity(Slug);
	if (!Member) return null;
	const Team = (await ListCommunityMembers(Viewer, Card.Id)).Rows.filter((Row) => Row.Role !== "member");
	const Rules = Member.Rules.split("\n").map((Line) => Line.trim()).filter(Boolean);
	return (
		<div className="grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_264px]">
			<div className="min-w-0 space-y-9">
				<section>
					<h2 className="text-lg">{T("Rules")}</h2>
					{Rules.length > 0 ? <ol className="mt-2 divide-y divide-line border-y border-line">{Rules.map((Line, Position) => <li key={Position} className="flex gap-4 py-3"><span className="w-5 shrink-0 text-right text-muted tabular-nums">{Position + 1}</span><span className="max-w-prose wrap-anywhere">{Line}</span></li>)}</ol> : <p className="mt-1 text-muted">{T("This community has no written rules yet. Common courtesy applies.")}</p>}
					<p className="mt-3 text-sm text-muted">{T("If something breaks the rules, use Report on the post or profile. The person does not find out who sent it.")}</p>
				</section>
				{Card.Description && <section><h2 className="text-lg">{T("About")}</h2><p lang={LangOf(Card.Description, T.Language)} className="mt-2 max-w-prose whitespace-pre-line">{Card.Description}</p></section>}
			</div>
			<aside className="space-y-7 lg:border-l lg:border-line lg:pl-7">
				<section>
					<h2 className="text-sm font-semibold">{T("Who looks after it")}</h2>
					<ul className="mt-1.5">{Team.map((Row) => <li key={Row.Id}><Link href={`/u/${Row.Id}`} className="-mx-2 flex min-h-12 items-center gap-2.5 rounded-md px-2 hover:bg-hover"><Avatar Name={Row.Name} Image={Row.Image} Size="sm" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{Row.Name}</span><span className="block text-xs text-muted">{T(Roles[Row.Role])}</span></span></Link></li>)}</ul>
				</section>
				{(Member.Flat || Member.Entrance) && <section className="text-sm"><h2 className="font-semibold">{T("Your home")}</h2><p className="mt-1.5">{HomeLabel(T, Member)}</p><p className="mt-0.5 text-muted">{T("Only you and the people who run the community see this. Ask them if it is wrong.")}</p></section>}
				<dl className="space-y-3 text-sm">
					<div><dt className="text-muted">{T("Who can join")}</dt><dd>{PrivacyLabel(T, Card.Privacy)}</dd></div>
					{Card.PlaceName && <div><dt className="text-muted">{T("Place")}</dt><dd>{Card.PlaceName}</dd></div>}
					{Member.Topic && <div><dt className="text-muted">{T("Topic")}</dt><dd>{T(Interests[Member.Topic as keyof typeof Interests])}</dd></div>}
					<div><dt className="text-muted">{T("Started")}</dt><dd>{FormatDate(Member.CreatedAt, T.Language, { month: "long", year: "numeric" })}</dd></div>
				</dl>
			</aside>
		</div>
	);
}
