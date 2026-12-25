"use client";

import { Bell, Bookmark, Building2, CalendarDays, ChevronsUpDown, Compass, House, Landmark, Layers, LogOut, MessageCircle, Moon, PenLine, Plus, Search, Settings, Shield, SlidersHorizontal, Sun, Trees, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { SetTheme, SwitchCommunity } from "@/app/actions";
import { useT } from "@/i18n/client";
import { SignOut } from "@/lib/auth-client";

import { Button } from "../button";
import { Cx } from "../cx";
import { Avatar } from "../display";
import { LogoMark } from "../logo";
import { Menu, type MenuItem } from "../menu";
import { CreateDialog } from "./create";
import { useUnread } from "./unread";

type Person = { Id: string; Name: string; Image: string | null; IsPlatform: boolean; Theme: "system" | "light" | "dark" };
type Community = { Id: string; Slug: string; Name: string; Kind: "neighborhood" | "building" | "group" | "municipality"; LogoId: string | null; CanManage: boolean };
type ShellProps = { Person: Person; Communities: Community[]; ActiveId: string | null };

const KindIcons = { neighborhood: Trees, building: Building2, group: Users, municipality: Landmark };

function useSections() {
	const T = useT();
	const Path = usePathname();
	const Unread = useUnread();
	const Under = (...Roots: string[]) => Roots.some((Root) => Path === Root || Path.startsWith(`${Root}/`));
	return [
		{ Label: T("Home"), Href: "/home", Icon: House, IsActive: Under("/home", "/p"), Count: 0 },
		{ Label: T("Discover"), Href: "/discover", Icon: Compass, IsActive: Under("/discover", "/market", "/help", "/directory", "/lost", "/issues", "/c", "/communities", "/facilities"), Count: 0 },
		{ Label: T("Events"), Href: "/events", Icon: CalendarDays, IsActive: Under("/events"), Count: 0 },
		{ Label: T("Messages"), Href: "/messages", Icon: MessageCircle, IsActive: Under("/messages"), Count: Unread.Messages },
	];
}

function CommunitySwitcher(Props: ShellProps & { IsCompact?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const Path = usePathname();
	const [IsSwitching, Start] = useTransition();
	const Active = Props.Communities.find((Item) => Item.Id === Props.ActiveId);
	const Choose = (Id: string | null) =>
		Start(async () => {
			await SwitchCommunity(Id);
			if (/^\/(c|p)\//.test(Path)) Router.push("/home");
			else Router.refresh();
		});
	const Items: MenuItem[] = [
		{ Label: T("All my communities"), Icon: <Layers />, IsChecked: !Active, OnSelect: () => Choose(null) },
		...Props.Communities.map((Item): MenuItem => {
			const Icon = KindIcons[Item.Kind];
			return { Label: Item.Name, Icon: <Icon />, IsChecked: Item.Id === Props.ActiveId, OnSelect: () => Choose(Item.Id) };
		}),
		"divider",
		...(Active ? [{ Label: T("About {name}", { name: Active.Name }), Icon: <Users />, Href: `/c/${Active.Slug}` }] : []),
		...(Active?.CanManage ? [{ Label: T("Manage community"), Icon: <SlidersHorizontal />, Href: `/c/${Active.Slug}/manage` }] : []),
		{ Label: T("Find or start a community"), Icon: <Plus />, Href: "/communities" },
	];
	const ActiveIcon = Active ? KindIcons[Active.Kind] : Layers;
	return (
		<Menu
			Label={T("Switch community. Now showing {name}", { name: Active?.Name ?? T("All my communities") })}
			Align="start"
			Width="w-72"
			Items={Items}
			TriggerClass={Cx("flex min-w-0 items-center gap-2.5 rounded-md text-left transition-colors hover:bg-hover", Props.IsCompact ? "h-11 max-w-[52vw] px-1.5" : "h-13 w-full border border-line bg-surface px-3", IsSwitching && "opacity-60")}
			Trigger={
				<>
					{Active?.LogoId ? <Avatar Name={Active.Name} Image={Active.LogoId} Size="sm" IsSquare /> : <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink"><ActiveIcon className="size-4" /></span>}
					<span className="min-w-0 flex-1 truncate text-sm font-semibold">{Active?.Name ?? T("All my communities")}</span>
					<ChevronsUpDown className="size-4 shrink-0 text-muted" />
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
			Label={T("Your account")}
			Side={Props.IsCompact ? "bottom" : "top"}
			Align={Props.IsCompact ? "end" : "start"}
			Width="w-60"
			Items={Items}
			TriggerClass={Props.IsCompact ? "flex size-11 items-center justify-center rounded-md hover:bg-hover" : "flex h-13 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors hover:bg-hover"}
			Trigger={
				<>
					<Avatar Name={Props.Person.Name} Image={Props.Person.Image} Size="sm" />
					{!Props.IsCompact && <span className="min-w-0 flex-1 truncate text-sm font-medium">{Props.Person.Name}</span>}
					{!Props.IsCompact && <ChevronsUpDown className="size-4 text-muted" />}
				</>
			}
		/>
	);
}

function CountMark(Props: { Count: number; className?: string }) {
	if (Props.Count === 0) return null;
	return <span className={Cx("flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-clay px-1 text-[11px] font-semibold text-canvas tabular-nums", Props.className)}>{Props.Count > 99 ? "99+" : Props.Count}</span>;
}

export function SideBar(Props: ShellProps) {
	const T = useT();
	const Path = usePathname();
	const Unread = useUnread();
	const Sections = useSections();
	const [IsCreating, SetIsCreating] = useState(false);
	const Rows = [...Sections, { Label: T("Notifications"), Href: "/notifications", Icon: Bell, IsActive: Path.startsWith("/notifications"), Count: Unread.Notifications }];
	return (
		<aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-3 py-4 lg:flex">
			<div className="mb-4 flex items-center justify-between pl-2">
				<Link href="/home" className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight"><LogoMark className="size-7" />Neighborly</Link>
				<Link href="/search" aria-label={T("Search")} title={T("Search")} className="flex size-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"><Search className="size-[18px]" /></Link>
			</div>
			<CommunitySwitcher {...Props} />
			<Button Kind="primary" Icon={<PenLine />} className="mt-3 w-full" onClick={() => SetIsCreating(true)}>{T("Create")}</Button>
			<nav aria-label={T("Main")} className="mt-4 flex flex-col gap-0.5">
				{Rows.map((Row) => (
					<Link key={Row.Href} href={Row.Href} aria-current={Row.IsActive ? "page" : undefined} className={Cx("flex h-10 items-center gap-3 rounded-md px-3 font-medium transition-colors", Row.IsActive ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-hover hover:text-ink")}>
						<Row.Icon className="size-[18px]" aria-hidden />
						<span className="flex-1">{Row.Label}</span>
						<CountMark Count={Row.Count} />
					</Link>
				))}
			</nav>
			<div className="mt-auto border-t border-line pt-2"><PersonMenu Person={Props.Person} /></div>
			<CreateDialog IsOpen={IsCreating} OnClose={() => SetIsCreating(false)} />
		</aside>
	);
}

export function TopBar(Props: ShellProps) {
	const T = useT();
	const Unread = useUnread();
	return (
		<header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-1 border-b border-line bg-canvas px-2 pt-[env(safe-area-inset-top)] lg:hidden">
			<CommunitySwitcher {...Props} IsCompact />
			<div className="ml-auto flex items-center">
				<Link href="/search" aria-label={T("Search")} className="flex size-11 items-center justify-center rounded-md text-muted"><Search className="size-5" /></Link>
				<Link href="/notifications" aria-label={T.Count(Unread.Notifications, "Notifications, {n} unread", "Notifications, {n} unread")} className="relative flex size-11 items-center justify-center rounded-md text-muted"><Bell className="size-5" /><CountMark Count={Unread.Notifications} className="absolute top-1 right-0.5" /></Link>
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
		<Link key={Row.Href} href={Row.Href} aria-current={Row.IsActive ? "page" : undefined} className={Cx("relative flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium", Row.IsActive ? "text-brand-ink" : "text-muted")}>
			<Row.Icon className="size-[22px]" strokeWidth={Row.IsActive ? 2.25 : 1.75} aria-hidden />
			{Row.Label}
			<CountMark Count={Row.Count} className="absolute top-1 left-1/2 ml-1" />
		</Link>
	);
	return (
		<>
			<nav aria-label={T("Main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
				{Sections.slice(0, 2).map(Tab)}
				<button type="button" onClick={() => SetIsCreating(true)} className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted">
					<span className="flex h-7 w-10 items-center justify-center rounded-md bg-brand text-on-brand"><Plus className="size-5" aria-hidden /></span>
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

