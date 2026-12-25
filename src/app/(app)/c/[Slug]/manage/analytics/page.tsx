import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Bars } from "@/features/community/bars";
import { WeekChart } from "@/features/community/charts";
import { LoadManaged } from "@/features/community/load";
import { UpgradeNote } from "@/features/community/upgrade-note";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetAnalytics } from "@/server/services/community-analytics";
import { ButtonClass } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { PageHeader } from "@/ui/display";
import { FormatDate, Locale } from "@/ui/time";

type PageProps = { params: Promise<{ Slug: string }>; searchParams: Promise<{ weeks?: string }> };

export async function generateMetadata(Props: PageProps): Promise<Metadata> {
	return { title: `${(await GetT())("Analytics")}, ${(await LoadManaged((await Props.params).Slug)).Community.Name}` };
}

export default async function AnalyticsPage(Props: PageProps) {
	const [{ Slug }, Search, T] = await Promise.all([Props.params, Props.searchParams, GetT()]);
	const { Viewer, Community } = await LoadManaged(Slug);
	if (!Community.IsAdmin) notFound();
	const Path = `/c/${Slug}/manage/analytics`;
	if (!Community.Entitlements.Analytics) return <><PageHeader Title={T("Analytics")} /><UpgradeNote Slug={Slug} Title={T("See what works in your community")} Text={T("Community Pro shows weekly activity, growth, what people write about, how fast questions get answered, and who reads announcements. Counts only, never what a single person does.")} /></>;
	const Weeks = Search.weeks === "26" ? 26 : 12;
	const Data = await GetAnalytics(Viewer, Community.Id, Weeks);
	const Percent = (Part: number, Whole: number) => (Whole === 0 ? null : Math.round((Part / Whole) * 100));
	const Share = (Value: number) => (Value / 100).toLocaleString(Locale(T.Language), { style: "percent" });
	const Took = Percent(Data.TookPart, Data.Members);
	const Answered = Percent(Data.Answered, Data.Asked);
	const Average = (Values: number[]) => Math.round(Values.reduce((Sum, Value) => Sum + Value, 0) / Math.max(1, Values.length));
	const Reply = Data.MedianReplyHours;
	const Numbers = [
		{ Label: T("Took part"), Value: Took === null ? T("No data") : Share(Took), Hint: T("{n} of {total} members wrote, reacted, or signed up", { n: Data.TookPart, total: Data.Members }) },
		{ Label: T("Wrote a post"), Value: String(Data.Writers), Hint: T("different people") },
		{ Label: T("Questions answered"), Value: Answered === null ? T("No data") : Share(Answered), Hint: Data.Asked === 0 ? T("nobody asked in this period") : T("{n} of {total}, including requests for help", { n: Data.Answered, total: Data.Asked }) },
		{ Label: T("First reply"), Value: Reply === null ? T("No data") : Reply < 1 ? T("Under an hour") : Reply < 48 ? T.Count(Math.round(Reply), "{n} hour", "{n} hours") : T.Count(Math.round(Reply / 24), "{n} day", "{n} days"), Hint: T("typical wait") },
	];
	return (
		<>
			<PageHeader Title={T("Analytics")} Actions={Community.Entitlements.Exports ? <a href={`/c/${Slug}/manage/export/activity`} download className={ButtonClass({})}><Download aria-hidden />{T("Download CSV")}</a> : undefined} />
			<nav aria-label={T("Period")} className="mb-5 flex gap-1">{([12, 26] as const).map((Item) => <Link key={Item} href={Item === 12 ? Path : `${Path}?weeks=26`} scroll={false} aria-current={Weeks === Item ? "true" : undefined} className={Cx("inline-flex h-9 items-center rounded-md px-3 text-sm font-medium pointer-coarse:h-11", Weeks === Item ? "bg-hover" : "text-muted hover:bg-hover")}>{Item === 12 ? T("Last 12 weeks") : T("Last 6 months")}</Link>)}</nav>
			<dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 xl:grid-cols-4">{Numbers.map((Item) => <div key={Item.Label}><dt className="text-sm text-muted">{Item.Label}</dt><dd><span className="block text-2xl font-semibold">{Item.Value}</span><span className="block text-sm text-muted">{Item.Hint}</span></dd></div>)}</dl>
			<div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
				<WeekChart Kind="columns" Title={T("Active people per week")} Summary={T("About {n} in a typical week", { n: Average(Data.Weeks.slice(0, -1).map((Row) => Row.Active)) })} ValueLabel={T("active people")} Points={Data.Weeks.map((Row) => ({ Week: Row.Week, Value: Row.Active }))} />
				<WeekChart Kind="line" Title={T("Members")} Summary={T("{n} joined in this period, counting those who stayed", { n: Data.Weeks.reduce((Sum, Row) => Sum + Row.Joined, 0) })} ValueLabel={T("members")} Points={Data.Weeks.map((Row) => ({ Week: Row.Week, Value: Row.Members }))} />
				<WeekChart Kind="columns" Title={T("Things that helped someone")} Summary={T("Answers, attendance, help given, items exchanged, and announcements read")} ValueLabel={T("in total")} Points={Data.Meaningful.map((Row) => ({ Week: Row.Week, Value: Row.Total, Parts: [{ Label: T("Questions answered"), Value: Row.Answered }, { Label: T("Went to an event"), Value: Row.Attended }, { Label: T("Help given"), Value: Row.Helped }, { Label: T("Items exchanged"), Value: Row.Exchanged }, { Label: T("Announcements read"), Value: Row.Read }] }))} />
				<section aria-labelledby="topics">
					<h2 id="topics" className="text-base">{T("What people write about")}</h2>
					<p className="text-sm text-muted">{T("Posts in this period")}</p>
					{Data.Categories.length > 0 ? <Bars Label={T("What people write about")} Rows={Data.Categories.map((Row) => ({ Key: Row.Category, Label: T(PostCategories[Row.Category as PostCategory]), Value: Row.Posts, Text: String(Row.Posts) }))} /> : <p className="mt-3 text-muted">{T("No posts in this period.")}</p>}
				</section>
				<section aria-labelledby="reach" className="xl:col-span-2">
					<h2 id="reach" className="text-base">{T("Who reads announcements")}</h2>
					<p className="text-sm text-muted">{T("Read means that the whole text was on screen. Confirmed means that the person pressed the button. You see numbers, never names.")}</p>
					{Data.Announcements.length > 0 ? <Bars Label={T("Who reads announcements")} Ceiling={100} Rows={Data.Announcements.map((Row) => ({ Key: Row.Id, Label: `${Row.Title} (${FormatDate(Row.PublishAt, T.Language, { day: "numeric", month: "short" })})`, Value: Percent(Row.Reads, Row.Audience) ?? 0, Text: Row.Confirmed === null ? T("read by {n}%", { n: Percent(Row.Reads, Row.Audience) ?? 0 }) : T("read by {n}%, confirmed by {m}%", { n: Percent(Row.Reads, Row.Audience) ?? 0, m: Percent(Row.Confirmed, Row.Audience) ?? 0 }), Href: `/p/${Row.Id}` }))} /> : <p className="mt-3 text-muted">{T("No announcements yet")}</p>}
				</section>
			</div>
			<p className="mt-8 max-w-prose text-sm text-muted">{T("Weeks start on Monday, and the last one is still running. These are counts only. Nobody can see here what a single person did.")}</p>
		</>
	);
}
