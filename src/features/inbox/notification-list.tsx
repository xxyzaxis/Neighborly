"use client";

import { BellRing, Briefcase, CalendarDays, Check, CheckCheck, CircleDot, HandHeart, Megaphone, MessageCircle, MessagesSquare, AtSign, ShieldAlert, Gavel, Tag, Ticket, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { MarkAllReadAction, SetNotificationReadAction } from "@/app/(app)/notifications/actions";
import { useT } from "@/i18n/client";
import type { NotificationKind } from "@/lib/catalog";
import type { NotificationFilter, NotificationItem, NotificationPage } from "@/server/services/notifications";
import { Button, IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Badge, Empty } from "@/ui/display";
import { useUnread } from "@/ui/shell/unread";
import { Ago, FormatDate } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { Fetch, usePolling } from "./polling";

const Icons: Record<NotificationKind, typeof Tag> = { reply: MessagesSquare, mention: AtSign, message: MessageCircle, event: CalendarDays, announcement: Megaphone, safety: ShieldAlert, invitation: Ticket, listing: Tag, help: HandHeart, membership: UserRoundCheck, moderation: Gavel, business: Briefcase };

function Revive(Page: NotificationPage) {
	return Page.Items.map((Item) => ({ ...Item, CreatedAt: new Date(Item.CreatedAt) }));
}

export function NotificationList(Props: { Filter: NotificationFilter; Initial: NotificationPage }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const { Refresh, Notifications } = useUnread();
	const [Items, SetItems] = useState(Props.Initial.Items);
	const [HasMore, SetHasMore] = useState(Props.Initial.HasMore);
	const [IsLoading, SetIsLoading] = useState(false);
	const Address = `/notifications/list?filter=${Props.Filter}`;
	usePolling(async () => {
		const Page = await Fetch<NotificationPage>(Address);
		if (!Page) return;
		const Fresh = Revive(Page);
		SetItems((Current) => [...Fresh.filter((Item) => !Current.some((Known) => Known.Id === Item.Id) && (!Current[0] || Item.CreatedAt >= Current[0].CreatedAt)), ...Current]);
	}, () => 45_000);
	const SetRead = async (Item: NotificationItem, IsRead: boolean) => {
		const Paint = (Value: boolean) => SetItems((Current) => Current.map((Other) => (Other.Id === Item.Id ? { ...Other, IsRead: Value } : Other)));
		Paint(IsRead);
		if (!(await Run(() => SetNotificationReadAction(Item.Id, IsRead))).Ok) Paint(!IsRead);
		await Refresh();
	};
	const ReadAll = async () => {
		if (!(await Run(() => MarkAllReadAction(), { Success: T("Everything is marked as read.") })).Ok) return;
		SetItems((Current) => Current.map((Item) => ({ ...Item, IsRead: true })));
		await Refresh();
	};
	const LoadMore = async () => {
		SetIsLoading(true);
		const Page = await Fetch<NotificationPage>(`${Address}&before=${Items.at(-1)!.Id}`);
		SetIsLoading(false);
		if (!Page) return ShowToast(T("Could not reach Neighborly. Check your connection and try again."), { Kind: "error" });
		SetHasMore(Page.HasMore);
		SetItems((Current) => [...Current, ...Revive(Page).filter((Item) => !Current.some((Known) => Known.Id === Item.Id))]);
	};
	const Today = FormatDate(new Date(), "en");
	const Yesterday = FormatDate(new Date(Date.now() - 86_400_000), "en");
	const Days = Map.groupBy(Items, (Item) => FormatDate(Item.CreatedAt, "en"));
	const HasUnread = Notifications > 0 || Items.some((Item) => !Item.IsRead);
	if (Items.length === 0) return Props.Filter === "unread" ? <Empty Icon={<CheckCheck />} Title={T("You are all caught up")} Text={T("New notifications will appear here until you read them.")} /> : <Empty Icon={<BellRing />} Title={T("Nothing here yet")} Text={T("Replies, reminders, and official announcements will show up here.")} />;
	return (
		<>
			{[...Days].map(([Day, List], Position) => (
				<section key={Day} aria-labelledby={`day-${List[0]!.Id}`} className="mt-6">
					<div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3">
						<h2 id={`day-${List[0]!.Id}`} className="text-sm text-muted">{Day === Today ? T("Today") : Day === Yesterday ? T("Yesterday") : FormatDate(List[0]!.CreatedAt, T.Language, { weekday: "long", day: "numeric", month: "long" })}</h2>
						{Position === 0 && HasUnread && <Button Kind="ghost" Size="sm" Icon={<CheckCheck />} className="-mr-2" IsLoading={IsWorking} onClick={ReadAll}>{T("Mark all as read")}</Button>}
					</div>
					<ul className="-mx-4 divide-y divide-line border-t border-line sm:mx-0">
						{List.map((Item) => {
							const Icon = Icons[Item.Kind];
							return (
								<li key={Item.Id} className="group relative flex items-start gap-1 pr-2 transition-colors hover:bg-hover sm:pr-0">
									<Link href={Item.Href} onClick={() => !Item.IsRead && void SetRead(Item, true)} className="flex min-w-0 flex-1 gap-3 py-3.5 pl-4 focus-visible:-outline-offset-2 sm:pl-2">
										<span className="relative size-10 shrink-0">
											{Item.ActorName ? (
												<>
													<Avatar Name={Item.ActorName} Image={Item.ActorImage} />
													<span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-line bg-surface text-brand-ink"><Icon className="size-3" aria-hidden /></span>
												</>
											) : (
												<span className={Cx("flex size-10 items-center justify-center rounded-full", Item.Priority === "urgent" ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand-ink")}><Icon className="size-[18px]" aria-hidden /></span>
											)}
										</span>
										<span className="min-w-0 flex-1">
											{Item.Priority === "urgent" && <Badge Tone="danger" className="mb-1">{T("Urgent")}</Badge>}
											<span className={Cx("block break-words", Item.IsRead ? "text-ink/85" : "font-medium")}>{T(Item.Template, Item.Params)}</span>
											<span className="mt-0.5 block text-sm text-muted">{Item.CommunityName && `${Item.CommunityName} · `}{Day === Today ? <Ago Value={Item.CreatedAt} Language={T.Language} /> : <time dateTime={Item.CreatedAt.toISOString()}>{FormatDate(Item.CreatedAt, T.Language, { timeStyle: "short" })}</time>}</span>
										</span>
									</Link>
									<div className="flex items-center gap-1 self-center">
										{!Item.IsRead && <span className="size-2 rounded-full bg-clay"><span className="sr-only">{T("Unread")}</span></span>}
										<IconButton Label={Item.IsRead ? T("Mark as unread") : T("Mark as read")} className={Cx(Item.IsRead && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden")} onClick={() => SetRead(Item, !Item.IsRead)}>{Item.IsRead ? <CircleDot /> : <Check />}</IconButton>
									</div>
								</li>
							);
						})}
					</ul>
				</section>
			))}
			{HasMore && <div className="mt-6 flex justify-center"><Button IsLoading={IsLoading} onClick={LoadMore}>{T("Show older")}</Button></div>}
		</>
	);
}
