"use client";

import { BellOff, Inbox as InboxIcon, MailCheck, MessageCircle, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import type { ConversationFilter, ConversationPage } from "@/server/services/messages";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Empty, SkeletonRows } from "@/ui/display";
import { Ago } from "@/ui/time";
import { useToast } from "@/ui/toast";

import { Fetch, usePolling } from "./polling";

const RefreshContext = createContext<() => Promise<void>>(async () => {});

export function useInboxRefresh() {
	return useContext(RefreshContext);
}

function Address(Filter: ConversationFilter, Before?: string) {
	return `/messages/list?${new URLSearchParams({ filter: Filter, ...(Before ? { before: Before } : {}) })}`;
}

export function Inbox(Props: { Initial: ConversationPage; children: ReactNode }) {
	const T = useT();
	const Router = useRouter();
	const Path = usePathname();
	const Query = useSearchParams();
	const ShowToast = useToast();
	const Wanted = Query.get("filter");
	const Filter: ConversationFilter = Wanted === "unread" || Wanted === "requests" ? Wanted : "all";
	const [Page, SetPage] = useState({ Filter: "all" as ConversationFilter, ...Props.Initial });
	const [IsLoadingMore, SetIsLoadingMore] = useState(false);
	const Latest = useRef(Filter);
	Latest.current = Filter;
	const OpenId = Path.split("/")[2];
	const Load = async (Next = Latest.current) => {
		const Fresh = await Fetch<ConversationPage>(Address(Next));
		if (!Fresh || Latest.current !== Next) return;
		SetPage((Current) => {
			const Kept = Current.Filter === Next && Current.Items.length > 30 && Fresh.Next ? Current.Items.filter((Item) => !Fresh.Items.some((Other) => Other.Id === Item.Id) && new Date(Item.At) < new Date(Fresh.Items.at(-1)!.At)) : [];
			return { Filter: Next, ...Fresh, Items: [...Fresh.Items, ...Kept], Next: Kept.length > 0 ? Current.Next : Fresh.Next };
		});
	};
	usePolling(Load, () => 12_000);
	const Choose = (Next: ConversationFilter) => {
		if (Next !== Filter) Router.replace(`${Path}${Next === "all" ? "" : `?filter=${Next}`}`, { scroll: false });
	};
	useEffect(() => {
		if (Page.Filter !== Filter) void Load(Filter);
	}, [Filter]);
	useEffect(() => {
		if (OpenId && !Page.Items.some((Item) => Item.Id === OpenId)) void Load();
	}, [OpenId]);
	const LoadMore = async () => {
		SetIsLoadingMore(true);
		const More = await Fetch<ConversationPage>(Address(Filter, Page.Next!));
		SetIsLoadingMore(false);
		if (!More) return ShowToast(T("Could not reach Neighborly. Check your connection and try again."), { Kind: "error" });
		SetPage((Current) => ({ ...Current, Next: More.Next, Items: [...Current.Items, ...More.Items.filter((Item) => !Current.Items.some((Known) => Known.Id === Item.Id))] }));
	};
	const Filters: { Value: ConversationFilter; Label: string; Count?: number }[] = [
		{ Value: "all", Label: T("All") },
		{ Value: "unread", Label: T("Unread") },
		{ Value: "requests", Label: T("Requests"), Count: Page.Requests },
	];
	const IsReady = Page.Filter === Filter;
	return (
		<RefreshContext value={Load}>
			<div className="lg:-mx-8 lg:-mt-8 lg:-mb-12 lg:grid lg:h-dvh lg:grid-cols-[340px_minmax(0,1fr)] lg:overflow-hidden xl:border-r xl:border-line">
				<section aria-label={T("Conversations")} className={Cx("lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-line", OpenId && "max-lg:hidden")}>
					<header className="lg:px-5 lg:pt-7">
						<h1 className="text-2xl">{T("Messages")}</h1>
						<div role="group" aria-label={T("Show")} className="-mx-4 mt-3 flex flex-wrap gap-x-5 border-b border-line px-4 lg:-mx-5 lg:px-5">
							{Filters.map((Item) => (
								<button key={Item.Value} type="button" aria-pressed={Item.Value === Filter} onClick={() => Choose(Item.Value)} className={Cx("-mb-px flex h-11 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors", Item.Value === Filter ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink")}>
									{Item.Label}
									{Boolean(Item.Count) && <span className="rounded-sm bg-brand-soft px-1.5 text-xs text-brand-ink tabular-nums">{Item.Count}</span>}
								</button>
							))}
						</div>
					</header>
					<div className="-mx-4 min-h-0 flex-1 lg:mx-0 lg:overflow-y-auto">
						{!IsReady ? (
							<div className="px-4 lg:px-5"><SkeletonRows Count={4} /></div>
						) : Page.Items.length === 0 ? (
							Filter === "all" ? (
								<Empty Icon={<MessageCircle />} Title={T("No conversations yet")} Text={T("Write to a neighbor from their profile, a listing, an event, or a request for help. It will show up here.")} />
							) : Filter === "unread" ? (
								<Empty Icon={<MailCheck />} Title={T("You are all caught up")} Text={T("New replies will appear here until you read them.")} />
							) : (
								<Empty Icon={<UserRoundCheck />} Title={T("No requests")} Text={T("When someone outside your communities writes to you, you decide here whether to answer.")} />
							)
						) : (
							<ul className="divide-y divide-line">
								{Page.Items.map((Item) => {
									const Name = Item.Name ?? T("Former neighbor");
									const Preview = Item.IsDeleted ? T("Message deleted") : Item.Preview || (Item.HasImage ? T("Photo") : "");
									return (
										<li key={Item.Id}>
											<Link href={`/messages/${Item.Id}${Filter === "all" ? "" : `?filter=${Filter}`}`} aria-current={Item.Id === OpenId ? "page" : undefined} className={Cx("flex gap-3 px-4 py-3.5 transition-colors hover:bg-hover focus-visible:-outline-offset-2 lg:px-5", Item.Id === OpenId && "bg-sunken")}>
												<Avatar Name={Name} Image={Item.Image} />
												<span className="min-w-0 flex-1">
													<span className="flex items-baseline gap-2">
														<span className={Cx("min-w-0 truncate", Item.IsUnread ? "font-semibold" : "font-medium")}>{Name}</span>
														{Item.IsMuted && <BellOff className="size-3.5 shrink-0 self-center text-muted" role="img" aria-label={T("Muted")} />}
														<Ago Value={new Date(Item.At)} Language={T.Language} className="ml-auto shrink-0 text-xs text-muted" />
													</span>
													{Item.Subject && <span lang={LangOf(Item.Subject, T.Language)} className="block truncate text-sm text-brand-ink">{Item.Subject}</span>}
													<span className="flex items-center gap-2">
														<span className={Cx("min-w-0 flex-1 truncate text-sm", Item.IsUnread ? "text-ink" : "text-muted", Item.IsDeleted && "italic")}>{Item.IsMine ? T("You: {text}", { text: Preview }) : <span lang={Item.Preview && !Item.IsDeleted ? LangOf(Item.Preview, T.Language) : undefined}>{Preview}</span>}</span>
														{Item.IsUnread && <span className="size-2 shrink-0 rounded-full bg-clay"><span className="sr-only">{T("Unread")}</span></span>}
													</span>
												</span>
											</Link>
										</li>
									);
								})}
							</ul>
						)}
						{IsReady && Page.Next && <div className="flex justify-center py-4"><Button Size="sm" IsLoading={IsLoadingMore} onClick={LoadMore}>{T("Show older")}</Button></div>}
					</div>
				</section>
				<div className={Cx("min-w-0 lg:min-h-0", !OpenId && "max-lg:hidden")}>{Props.children}</div>
			</div>
		</RefreshContext>
	);
}

export function NoThread() {
	const T = useT();
	return <div className="hidden h-full items-center justify-center lg:flex"><Empty Icon={<InboxIcon />} Title={T("Choose a conversation")} Text={T("Pick one on the left to read and reply.")} /></div>;
}
