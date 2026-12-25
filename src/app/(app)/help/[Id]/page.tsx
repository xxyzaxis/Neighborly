import { Clock, Coffee, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Discussion } from "@/features/feed/discussion";
import { LangOf } from "@/features/feed/text";
import { ContactButton } from "@/features/inbox/contact-button";
import { AuthorSteps, MyResponse, RespondForm, ResponseList } from "@/features/market/help-steps";
import { HelpIcons } from "@/features/market/icons";
import { ItemMenu } from "@/features/market/item-menu";
import { OrNotFound } from "@/features/market/load";
import { HelpCategories, HelpStatuses } from "@/lib/catalog";
import { GetT } from "@/server/i18n";
import { GetHelp } from "@/server/services/help";
import { RequirePageViewer } from "@/server/session";
import { Avatar, BackLink, Badge, Notice, VerifiedMark } from "@/ui/display";
import { Ago } from "@/ui/time";

import { DeleteHelpAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Neighbors helping neighbors") };
}

export default async function HelpDetailPage(Props: { params: Promise<{ Id: string }> }) {
	const [{ Id }, Viewer, T] = await Promise.all([Props.params, RequirePageViewer(), GetT()]);
	const Request = await OrNotFound(GetHelp(Viewer, Id));
	const IsOffer = Request.Direction === "offer";
	const IsOpen = ["open", "responses"].includes(Request.Status);
	const IsActive = IsOpen || Request.Status === "in_progress";
	const IsHelper = Request.HelperId === Viewer.Id;
	const Mine = Request.IsMine ? undefined : Request.Responses[0];
	const Others = Request.IsMine ? Request.Responses.filter((Response) => Response.UserId !== Request.HelperId) : [];
	const Icon = HelpIcons[Request.Category as keyof typeof HelpIcons] ?? HelpIcons.other;
	const FirstName = Request.AuthorName.split(" ")[0]!;
	return (
		<div className="max-w-2xl">
			<BackLink Href="/help" Label={T("Help")} />
			<article>
				<header className="flex items-center gap-3">
					<Avatar Name={Request.AuthorName} Image={Request.AuthorImage} Size="lg" />
					<div className="min-w-0 flex-1">
						<p className="text-base"><Link href={`/u/${Request.AuthorId}`} className="font-semibold hover:underline">{Request.AuthorName}</Link>{Request.IsAuthorVerified && <> <VerifiedMark Label={T("Verified resident")} /></>} {IsOffer ? T("offers help") : T("needs help")}</p>
						<p className="text-sm text-muted">{Request.CommunityName} · <Ago Value={Request.CreatedAt} Language={T.Language} /></p>
					</div>
					<ItemMenu Person={{ Id: Request.AuthorId, Name: Request.AuthorName }} PostId={Request.PostId} CommunityId={Request.CommunityId} IsMine={Request.IsMine} BackHref="/help" EditHref={IsActive ? `/help/${Id}/edit` : undefined} Delete={{ Work: DeleteHelpAction.bind(null, Id), Label: T("Delete"), Title: T("Delete this?"), Text: T("It disappears for everyone, together with the answers and comments."), Done: T("Deleted.") }} />
				</header>
				<h1 lang={LangOf(Request.Title, T.Language)} className="mt-6 text-2xl break-words">{Request.Title}</h1>
				{Request.Description && <p lang={LangOf(Request.Description, T.Language)} className="mt-3 text-lg leading-relaxed break-words whitespace-pre-line">{Request.Description}</p>}
				<ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-muted [&_svg]:size-4">
					<li className="inline-flex items-center gap-2"><Icon aria-hidden />{T(HelpCategories[Request.Category as keyof typeof HelpCategories] ?? "Other")}</li>
					{Request.Timing && <li className="inline-flex items-center gap-2"><Clock aria-hidden /><span className="sr-only">{T("When")}: </span><span lang={LangOf(Request.Timing, T.Language)}>{Request.Timing}</span></li>}
					{Request.Area && <li className="inline-flex items-center gap-2"><MapPin aria-hidden /><span className="sr-only">{T("Roughly where")}: </span><span lang={LangOf(Request.Area, T.Language)}>{Request.Area}</span></li>}
					{Request.Reward && <li className="inline-flex items-center gap-2"><Coffee aria-hidden /><span className="sr-only">{T("A small thank-you")}: </span><span lang={LangOf(Request.Reward, T.Language)}>{Request.Reward}</span></li>}
				</ul>
			</article>
			<section aria-label={T("Answers")} className="mt-8 space-y-5">
				{!IsActive && (
					Request.Status === "completed" ? (
						<div className="rounded-lg bg-brand-soft p-5">
							<p className="font-medium text-brand-ink">{Request.HelperName ? (IsOffer ? T("Done. {helper} took up the offer.", { helper: Request.HelperName }) : T("Done, with help from {helper}.", { helper: Request.HelperName })) : T("Taken care of. Thank you, everyone.")}</p>
							{Request.ThanksNote && <blockquote lang={LangOf(Request.ThanksNote, T.Language)} className="mt-3 text-lg leading-relaxed break-words">{Request.ThanksNote}<footer className="mt-1 text-sm text-muted">{Request.AuthorName}</footer></blockquote>}
						</div>
					) : <Notice Title={T("Closed")}>{T("{name} no longer needs an answer.", { name: FirstName })}</Notice>
				)}
				{Request.IsMine && Request.Status !== "completed" && <AuthorSteps Id={Id} HelperId={Request.HelperId} HelperName={Request.HelperName} HelperImage={Request.HelperImage} Status={Request.Status} IsOffer={IsOffer} />}
				{Request.IsMine && IsActive && (Others.length > 0 || IsOpen) && (
					<div>
						<h2 className="border-b border-line pb-2 text-lg">{Request.HelperId ? T("Others who answered") : T("Who answered")}</h2>
						{Others.length > 0 ? <ResponseList Id={Id} Responses={Others} CanAccept={Request.Status === "responses"} IsOffer={IsOffer} /> : <p className="py-4 text-muted">{T("Nobody yet. We will tell you as soon as someone does.")}</p>}
					</div>
				)}
				{!Request.IsMine && IsHelper && Request.Status === "in_progress" && (
					<div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-brand-soft p-4">
						<div className="min-w-0 flex-1 basis-44"><p className="font-medium">{T("{name} said yes", { name: FirstName })}</p><p className="text-sm text-ink/80">{T("Agree on the time and place in messages.")}</p></div>
						<ContactButton UserId={Request.AuthorId} Context={{ HelpRequestId: Id }} Label={T("Message {name}", { name: FirstName })} Kind="primary" />
					</div>
				)}
				{Mine && <MyResponse Id={Id} Message={Mine.Message} Name={FirstName} IsHelper={IsHelper} CanWithdraw={IsActive} />}
				{!Request.IsMine && !Mine && IsOpen && <RespondForm Id={Id} Name={FirstName} IsOffer={IsOffer} />}
				{!Request.IsMine && !IsHelper && Request.Status === "in_progress" && <Notice Title={T("Someone is already on it")}>{T("Thank you for looking. If plans change, it will open again.")}</Notice>}
				{!Request.IsMine && IsOpen && Request.ResponseCount > 0 && <p className="text-sm text-muted"><Badge>{T(HelpStatuses[Request.Status])}</Badge> <span className="ml-1">{T.Count(Request.ResponseCount, "{n} neighbor answered", "{n} neighbors answered")}</span></p>}
			</section>
			<div className="mt-10"><Discussion PostId={Request.PostId} /></div>
		</div>
	);
}
