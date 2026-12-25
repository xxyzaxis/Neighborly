import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache, Suspense } from "react";

import { Discussion } from "@/features/feed/discussion";
import { AcknowledgeButton } from "@/features/feed/highlights";
import { PostCard } from "@/features/feed/post-card";
import { RemindButton } from "@/features/feed/remind-button";
import { Revisions } from "@/features/feed/revisions";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { ListMyCommunities } from "@/server/permissions";
import { CountAnnouncementReads, GetPost, ListRevisions } from "@/server/services/posts";
import { RequirePageViewer } from "@/server/session";
import { BackLink, Badge, Notice, SkeletonRows } from "@/ui/display";
import { InCommunity } from "@/ui/shell/place";
import { FormatDate } from "@/ui/time";

const Load = cache(async (Id: string) => {
	const Viewer = await RequirePageViewer();
	const Found = await GetPost(Viewer, Id).catch((Caught) => {
		if (Caught instanceof AppError) return null;
		throw Caught;
	});
	return { Viewer, Found };
});

export async function generateMetadata(Props: { params: Promise<{ Id: string }> }): Promise<Metadata> {
	const { Found } = await Load((await Props.params).Id);
	return { title: Found?.View.Title || Found?.View.Body.slice(0, 60) || (await GetT())("Post") };
}

export default async function PostPage(Props: { params: Promise<{ Id: string }>; searchParams: Promise<{ comment?: string }> }) {
	const { Viewer, Found } = await Load((await Props.params).Id);
	if (!Found) notFound();
	const { comment: Focus } = await Props.searchParams;
	if (Found.LinkedHref) redirect(Focus && /^[0-9a-f-]{36}$/.test(Focus) ? `${Found.LinkedHref}?comment=${Focus}` : Found.LinkedHref);
	const Post = Found.View;
	const [T, Mine, Reads, Changes] = await Promise.all([GetT(), ListMyCommunities(Viewer.Id), CountAnnouncementReads(Viewer, Post.Id), ListRevisions(Viewer, Post.Id)]);
	return (
		<div className="max-w-2xl">
			<InCommunity Id={Post.Community.Id} />
			{Post.HasLeft ? <BackLink Href="/p/left" Label={T("Left behind")} /> : <BackLink Href="/home" Label={T("Home")} />}
			{Post.HasLeft && <Notice className="mb-4">{T("You left {name}. Its members still see this post. You can edit or delete it from the menu.", { name: Post.Community.Name })}</Notice>}
			{Post.Priority !== "normal" && <div className="mb-3"><Badge Tone={Post.Priority === "urgent" ? "danger" : "amber"}>{Post.Priority === "urgent" ? T("Urgent") : T("Important")}</Badge></div>}
			<PostCard
				Post={Post}
				Communities={Mine.map((Community) => ({ Id: Community.Id, Name: Community.Name }))}
				HasCommunity
				IsFull
				Footer={Post.IsOfficial && !Post.IsScheduled ? (
					<div className="space-y-3">
						<Revisions Items={Changes} />
						{Post.ExpiresAt && !Post.IsExpired && <p className="text-sm text-muted">{T("Relevant until {date}", { date: FormatDate(Post.ExpiresAt, T.Language, { dateStyle: "medium", timeStyle: "short" }) })}</p>}
						{!Post.IsMine && Post.Priority !== "normal" && <AcknowledgeButton key={Post.Version} Post={Post} />}
						{Reads && (
							<dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
								<div><dt className="text-sm text-muted">{T("Read by")}</dt><dd className="font-semibold tabular-nums">{T("{n} of {total}", { n: Reads.Read, total: Reads.Members })}</dd></div>
								{Post.Priority !== "normal" && <div><dt className="text-sm text-muted">{T("Confirmed by")}</dt><dd className="font-semibold tabular-nums">{T("{n} of {total}", { n: Reads.Acknowledged, total: Reads.Members })}</dd></div>}
								<p className="basis-full text-xs text-muted">{T("Read means that the whole text was on screen. Confirmed means that the person pressed the button. You see numbers, never names.")}</p>
								{Reads.CanRemind ? <div className="basis-full"><RemindButton PostId={Post.Id} IsConfirming={Post.Priority !== "normal"} Missing={Reads.Members - (Post.Priority === "normal" ? Reads.Read : Reads.Acknowledged)} /></div> : Reads.RemindedAt && <p className="basis-full text-xs text-muted">{T("Reminder sent {date}", { date: FormatDate(Reads.RemindedAt, T.Language, { dateStyle: "medium", timeStyle: "short" }) })}</p>}
							</dl>
						)}
					</div>
				) : undefined}
			/>
			{Post.IsScheduled ? (
				<p className="mt-6 border-t border-line pt-5 text-muted">{T("Only you and other administrators can see this until it is published.")} <Link href={`/create?edit=${Post.Id}`} className="font-medium text-brand-ink hover:underline">{T("Change text or time")}</Link></p>
			) : (
				<div className="mt-5"><Suspense fallback={<SkeletonRows Count={3} />}><Discussion PostId={Post.Id} /></Suspense></div>
			)}
		</div>
	);
}
