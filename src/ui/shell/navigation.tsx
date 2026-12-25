"use client";

import { Bell, Bookmark, Building2, CalendarDays, ChevronsUpDown, Compass, House, Landmark, Layers, LoaderCircle, LogOut, MessageCircle, Moon, PenLine, Plus, Search, Settings, Shield, SlidersHorizontal, Sun, Trees, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { SetTheme } from "@/app/actions";
import { useT } from "@/i18n/client";
import { SignOut } from "@/lib/auth-client";

import { Button } from "../button";
import { Cx } from "../cx";
import { Avatar } from "../display";
import { LogoMark } from "../logo";
import { Menu, type MenuItem } from "../menu";
import { CreateDialog } from "./create";
import { useShell } from "./place";
import { useUnread } from "./unread";

type Person = { Id: string; Name: string; Image: string | null; IsPlatform: boolean; Theme: "system" | "light" | "dark" };
const KindIcons = { neighborhood: Trees, building: Building2, group: Users, municipality: Landmark };

function useSections() {
	const T = useT();
	const Path = usePathname();
	const Unread = useUnread();
	const { IsCommunityPage } = useShell();
	const Under = (...Roots: string[]) => Roots.some((Root) => Path === Root || Path.startsWith(`${Root}/`));
	return [
		{ Label: T("Home"), Href: "/home", Icon: House, IsActive: Under("/home", "/p"), Count: 0 },
		{ Label: T("Discover"), Href: "/discover", Icon: Compass, IsActive: !IsCommunityPage && Under("/discover", "/market", "/help", "/directory", "/lost", "/issues", "/c", "/communities", "/facilities"), Count: 0 },
		{ Label: T("Events"), Href: "/events", Icon: CalendarDays, IsActive: Under("/events"), Count: 0 },
		{ Label: T("Messages"), Href: "/messages", Icon: MessageCircle, IsActive: Under("/messages"), Count: Unread.Messages },
	];
}

function CommunitySwitcher(Props: { IsCompact?: boolean }) {
	const T = useT();
	const { Communities, Chosen, Shown, IsCommunityPage, IsForm, IsSwitching, Choose } = useShell();
	const IsFromPage = !IsSwitching && Shown?.Id !== Chosen?.Id;
	const Name = Shown?.Name ?? T("All communities");
	const Note = !IsFromPage ? null : IsForm ? T("Sharing here") : T("On this page");
	const Items: MenuItem[] = [
		{ Label: T("All communities"), Icon: <Layers />, IsChecked: !Shown, IsDisabled: IsForm, OnSelect: () => Choose(null) },
		...Communities.map((Item): MenuItem => {
			const Icon = KindIcons[Item.Kind];
			return { Label: Item.Name, Icon: <Icon />, IsChecked: Item.Id === Shown?.Id, OnSelect: () => Choose(Item.Id) };
		}),
		"divider",
		...(Shown ? [{ Label: T("Open community page"), Icon: <Users />, Href: `/c/${Shown.Slug}` }] : []),
		...(Shown?.CanManage ? [{ Label: T("Manage community"), Icon: <SlidersHorizontal />, Href: `/c/${Shown.Slug}/manage` }] : []),
		{ Label: T("My communities"), Icon: <Trees />, Href: "/communities" },
	];
	const ShownIcon = Shown ? KindIcons[Shown.Kind] : Layers;
	return (
		<Menu
			Label={T("{name}. Switch community", { name: [Name, Note].filter(Boolean).join(" ") })}
			Align="start"
			Width="w-72"
			Items={Items}
			TriggerClass={Cx("flex min-w-0 max-w-full items-center rounded-md text-left transition-colors hover:bg-hover", Props.IsCompact ? "min-h-[44px] gap-[min(0.625rem,2.4vw)] px-1.5" : "min-h-13 w-full gap-2.5 border px-3 py-1.5", IsCommunityPage ? "border-brand bg-brand-soft text-brand-ink" : !Props.IsCompact && "border-line bg-surface")}
			Trigger={
				<>
					{Shown?.LogoId ? <Avatar Name={Shown.Name} Image={Shown.LogoId} Size="sm" IsSquare className={Props.IsCompact ? "size-[min(2rem,9vw)]!" : undefined} /> : <span className={Cx("flex shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink", Props.IsCompact ? "size-[min(2rem,9vw)]" : "size-8")}><ShownIcon className="size-1/2" /></span>}
					<span className="min-w-0 flex-1 leading-tight"><span className={Cx("font-semibold", Props.IsCompact ? "line-clamp-2 text-[min(0.8125rem,4.8vw)] wrap-anywhere" : "block truncate text-sm")}>{Name}</span>{Note && <span className={Cx("block truncate text-muted", Props.IsCompact ? "text-[min(0.75rem,4vw)]" : "text-xs")}>{Note}</span>}</span>
					{IsSwitching ? <LoaderCircle className="size-4 shrink-0 animate-spin text-muted" /> : <ChevronsUpDown className="size-[min(1rem,4.5vw)] shrink-0 text-muted" />}
				</>
			}
		/>
	);
}

function PersonMenu(Props: { Person: Person; IsCompact?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const IsDark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
	const Items: MenuItem[] = [
		{ Label: T("Profile"), Icon: <UserRound />, Href: `/u/${Props.Person.Id}` },
		{ Label: T("Saved"), Icon: <Bookmark />, Href: "/saved" },
		{ Label: T("My communities"), Icon: <Users />, Href: "/communities" },
		{ Label: T("Organizations"), Icon: <Landmark />, Href: "/organizations" },
		{ Label: T("Settings"), Icon: <Settings />, Href: "/settings" },
		...(Props.Person.IsPlatform ? [{ Label: T("Platform administration"), Icon: <Shield />, Href: "/platform" }] : []),
		"divider",
		{ Label: IsDark ? T("Use light theme") : T("Use dark theme"), Icon: IsDark ? <Sun /> : <Moon />, OnSelect: async () => {
			const Next = IsDark ? "light" : "dark";
			document.documentElement.dataset.themeChoice = Next;
			document.documentElement.dataset.theme = Next;
			await SetTheme(Next);
			Router.refresh();
		} },
		{ Label: T("Sign out"), Icon: <LogOut />, OnSelect: () => SignOut() },
	];
	return (
		<Menu
			Label={T("{name}. Your account", { name: Props.Person.Name })}
			Side={Props.IsCompact ? "bottom" : "top"}
			Align={Props.IsCompact ? "end" : "start"}
			Width="w-60"
			Items={Items}
			TriggerClass={Props.IsCompact ? "flex size-[min(2.75rem,12.5vw)] items-center justify-center rounded-md hover:bg-hover" : "flex h-13 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors hover:bg-hover"}
			Trigger={
				<>
					<Avatar Name={Props.Person.Name} Image={Props.Person.Image} Size="sm" className={Props.IsCompact ? "size-[min(2rem,9vw)]! text-[min(0.75rem,4vw)]!" : undefined} />
					{!Props.IsCompact && <span className="min-w-0 flex-1 truncate text-sm font-medium">{Props.Person.Name}</span>}
					{!Props.IsCompact && <ChevronsUpDown className="size-4 shrink-0 text-muted" />}
				</>
			}
		/>
	);
}

function CountMark(Props: { Count: number; className?: string }) {
	if (Props.Count === 0) return null;
	return <span className={Cx("flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-clay px-1 text-[11px] font-semibold text-canvas tabular-nums", Props.className)}>{Props.Count > 99 ? "99+" : Props.Count}</span>;
}

export function SideBar(Props: { Person: Person }) {
	const T = useT();
	const Path = usePathname();
	const Unread = useUnread();
	const Sections = useSections();
	const [IsCreating, SetIsCreating] = useState(false);
	const Rows = [...Sections, { Label: T("Notifications"), Href: "/notifications", Icon: Bell, IsActive: Path.startsWith("/notifications"), Count: Unread.Notifications }];
	return (
		<aside aria-label={T("Main menu")} className="sticky top-0 hidden h-dvh flex-col border-r border-line px-3 py-4 lg:flex">
			<div className="mb-4 flex items-center justify-between pl-2">
				<Link href="/home" className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight"><LogoMark className="size-7" />Neighborly</Link>
				<Link href="/search" aria-label={T("Search")} title={T("Search")} className="flex size-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"><Search className="size-[18px]" /></Link>
			</div>
			<CommunitySwitcher />
			<Button Kind="primary" Icon={<PenLine />} className="mt-3 w-full" onClick={() => SetIsCreating(true)}>{T("Create")}</Button>
			<nav aria-label={T("Main")} className="mt-4 flex flex-col gap-0.5">
				{Rows.map((Row) => (
					<Link key={Row.Href} href={Row.Href} aria-current={Row.IsActive ? "page" : undefined} className={Cx("flex min-h-10 items-center gap-3 rounded-md px-3 font-medium transition-colors", Row.IsActive ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>
						<Row.Icon className="size-[18px] shrink-0" aria-hidden />
						<span className="min-w-0 flex-1 truncate">{Row.Label}</span>
						<CountMark Count={Row.Count} />
					</Link>
				))}
			</nav>
			<div className="mt-auto border-t border-line pt-2"><PersonMenu Person={Props.Person} /></div>
			<CreateDialog IsOpen={IsCreating} OnClose={() => SetIsCreating(false)} />
		</aside>
	);
}

export function TopBar(Props: { Person: Person }) {
	const T = useT();
	const Unread = useUnread();
	return (
		<header data-top-bar className="sticky top-0 z-30 flex h-[calc(var(--bar-height)+env(safe-area-inset-top))] items-center short:static gap-1 border-b border-line bg-canvas px-2 pt-[env(safe-area-inset-top)] lg:hidden">
			<div className="min-w-0 flex-1 max-w-72"><CommunitySwitcher IsCompact /></div>
			<div className="ml-auto flex shrink-0 items-center">
				<Link href="/search" aria-label={T("Search")} className="flex size-[min(2.75rem,12.5vw)] items-center justify-center rounded-md text-muted"><Search className="size-[min(1.25rem,6vw)]" /></Link>
				<Link href="/notifications" aria-label={T.Count(Unread.Notifications, "Notifications, {n} unread", "Notifications, {n} unread")} className="relative flex size-[min(2.75rem,12.5vw)] items-center justify-center rounded-md text-muted"><Bell className="size-[min(1.25rem,6vw)]" /><CountMark Count={Unread.Notifications} className="absolute top-1 right-0.5" /></Link>
				<PersonMenu Person={Props.Person} IsCompact />
			</div>
		</header>
	);
}

export function BottomBar() {
	const T = useT();
	const Sections = useSections();
	const Path = usePathname();
	const [IsCreating, SetIsCreating] = useState(false);
	if (/^\/messages\/.+/.test(Path)) return null;
	const Tab = (Row: (typeof Sections)[number]) => (
		<Link key={Row.Href} href={Row.Href} aria-current={Row.IsActive ? "page" : undefined} className={Cx("relative flex h-(--bar-height) min-w-0 flex-col items-center justify-center gap-1 text-[clamp(11px,0.6875rem,3.4vw)] leading-tight font-medium", Row.IsActive ? "text-brand-ink" : "text-muted")}>
			<Row.Icon className="size-[22px] shrink-0" strokeWidth={Row.IsActive ? 2.25 : 1.75} aria-hidden />
			{Row.Label}
			<CountMark Count={Row.Count} className="absolute top-1 left-1/2 ml-1" />
		</Link>
	);
	return (
		<>
			<nav data-bottom-bar aria-label={T("Main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] short:static lg:hidden">
				{Sections.slice(0, 2).map(Tab)}
				<button type="button" onClick={() => SetIsCreating(true)} className="flex h-(--bar-height) min-w-0 flex-col items-center justify-center gap-0.5 text-[clamp(11px,0.6875rem,3.4vw)] leading-tight font-medium text-muted">
					<span className="flex h-[28px] w-10 max-w-full items-center justify-center rounded-md bg-brand text-on-brand"><Plus className="size-5" aria-hidden /></span>
					{T("Create")}
				</button>
				{Sections.slice(2).map(Tab)}
			</nav>
			<CreateDialog IsOpen={IsCreating} OnClose={() => SetIsCreating(false)} />
		</>
	);
}

export function StatusBanner(Props: { Tone: "amber" | "danger"; Text: string; Href: string; Label: string }) {
	return (
		<div className={Cx("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-6 lg:px-8", Props.Tone === "amber" ? "bg-amber-soft" : "bg-danger-soft")}>
			<p>{Props.Text}</p>
			<Link href={Props.Href} className="font-semibold underline underline-offset-2">{Props.Label}</Link>
		</div>
	);
}

