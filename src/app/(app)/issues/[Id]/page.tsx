import { Check, Forward, Landmark, MapPin, Send, UserRoundCheck, X } from "lucide-react";
import type { Metadata } from "next";

import { MapView } from "@/features/discover/map-view";
import { Discussion } from "@/features/feed/discussion";
import { DetectLanguage, LangOf } from "@/features/feed/text";
import { Gallery } from "@/features/market/gallery";
import { ConfirmFixed, PlanForm, StaffUpdate } from "@/features/market/issue-steps";
import { ItemMenu } from "@/features/market/item-menu";
import { OrNotFound } from "@/features/market/load";
import { IssueCategories, IssueStatuses } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetIssue } from "@/server/services/issues";
import { RequirePageViewer } from "@/server/session";
import { Cx } from "@/ui/cx";
import { BackLink } from "@/ui/display";
import { FormatDate } from "@/ui/time";

import { WithdrawIssueAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Issue report") };
}

export default async function IssuePage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Issue = await OrNotFound(GetIssue(Viewer, Id));
	const Spoken = DetectLanguage(`${Issue.Title} ${Issue.Description}`, T.Language);
	const IsClosed = ["resolved", "declined"].includes(Issue.Status);
	const Icons = { submitted: Send, reviewed: UserRoundCheck, forwarded: Forward, resolved: Check, declined: X };
	const LastForward = Issue.Updates.findLast((Update) => Update.Status === "forwarded")?.Id;
	return (
		<>
			<BackLink Href="/issues" Label={T("Reported issues")} />
			<header className="flex items-start gap-3 border-b border-line pb-5">
				<div className="min-w-0 flex-1">
					<p className="text-sm text-muted">{T(IssueCategories[Issue.Category as keyof typeof IssueCategories] ?? "Other")} · {Issue.CommunityName}</p>
					<h1 lang={Spoken} className="mt-1 text-2xl break-words">{Issue.Title}</h1>
					<p className="mt-1.5 flex items-start gap-1.5"><MapPin className="mt-1 size-4 shrink-0 text-muted" aria-hidden /><span className="min-w-0 break-words">{Issue.Location}</span></p>
				</div>
				<ItemMenu PostId={Issue.PostId} CommunityId={Issue.CommunityId} IsMine={Issue.IsMine} BackHref="/issues" Delete={Issue.Status === "submitted" ? { Work: WithdrawIssueAction.bind(null, Id), Label: T("Withdraw report"), Title: T("Withdraw this report?"), Text: T("You can do this until an administrator reviews it."), Done: T("Report withdrawn.") } : undefined} />
			</header>
			<div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
				<div className="min-w-0 space-y-8">
					<section>
						<h2 className="mb-4 text-lg">{T("What has happened")}</h2>
						<ol>
							{Issue.Updates.map((Update, Position) => {
								const Icon = Icons[Update.Status];
								const IsLast = Position === Issue.Updates.length - 1;
								const Heading = Update.Status === "forwarded" && Update.Id === LastForward ? T("Forwarded to {recipient}", { recipient: Issue.ForwardedTo }) : T(IssueStatuses[Update.Status]);
								return (
									<li key={Update.Id} aria-current={IsLast ? "step" : undefined} className="relative flex gap-4 pb-6 last:pb-0">
										{!IsLast && <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px bg-line" />}
										<span aria-hidden className={Cx("flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4", IsLast && Update.Status === "resolved" ? "bg-brand text-on-brand" : IsLast && Update.Status !== "declined" ? "bg-amber-soft text-amber" : "bg-sunken text-muted")}><Icon /></span>
										<div className="min-w-0 pt-1">
											<p className="font-medium break-words">{Heading}</p>
											<p className="text-sm text-muted">{FormatDate(Update.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" })}{Update.ActorName && <> · {Update.ActorName}{Update.Status === "resolved" && Update.IsReporter && <> ({T("reported it")})</>}</>}</p>
											{Update.Note && <p lang={LangOf(Update.Note, T.Language)} className="mt-1.5 max-w-prose break-words whitespace-pre-line">{Update.Note}</p>}
										</div>
									</li>
								);
							})}
							{!IsClosed && <li className="mt-6 flex items-center gap-4 text-muted"><span aria-hidden className="mx-2 size-4 rounded-full border-2 border-dashed border-line-strong" />{Issue.Status === "submitted" ? T("Waiting for an administrator to look at it") : Issue.Status === "reviewed" ? T("Not forwarded to anyone yet") : T("Waiting for the recipient. We only know what administrators write here.")}</li>}
						</ol>
						{Issue.IsMine && !Issue.CanManage && !IsClosed && <div className="mt-6"><ConfirmFixed Id={Id} Status={Issue.Status} /></div>}
					</section>
					{Issue.Description && <section><h2 className="mb-1 text-lg">{T("Details")}</h2><p lang={Spoken} className="max-w-prose break-words whitespace-pre-line">{Issue.Description}</p></section>}
					<Discussion PostId={Issue.PostId} />
				</div>
				<aside className="space-y-6">
					{Issue.CanManage && <StaffUpdate key={Issue.Updates.length} Id={Id} Status={Issue.Status} ForwardedTo={Issue.ForwardedTo} />}
					{Issue.Staff && <PlanForm Id={Id} {...Issue.Staff} />}
					{Issue.Images.length > 0 && <Gallery Images={Issue.Images} Title={Issue.Title} />}
					{Issue.Lat !== null && Issue.Lng !== null && <MapView Points={[{ Id, Kind: "issue", Lat: Issue.Lat, Lng: Issue.Lng, Title: Issue.Title, Subtitle: Issue.Location, Href: `/issues/${Id}` }]} className="h-52" />}
					<p className="flex items-start gap-2 text-sm text-muted"><Landmark className="mt-0.5 size-4 shrink-0" aria-hidden />{T("Neighborly has no official link to authorities. This timeline shows only what residents and administrators recorded.")}</p>
				</aside>
			</div>
		</>
	);
}
