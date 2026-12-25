"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, startTransition, useContext, useEffectEvent, useLayoutEffect, useMemo, useState, useTransition, type ReactNode } from "react";

import { SwitchCommunity } from "@/app/actions";
import { useT } from "@/i18n/client";

import { Cx } from "../cx";
import { Skeleton, SkeletonRows } from "../display";
import { Announce } from "../toast";

export type ShellCommunity = { Id: string; Slug: string; Name: string; Kind: "neighborhood" | "building" | "group" | "municipality"; LogoId: string | null; CanManage: boolean };
type Place = { Id: string; OnChoose?: (Id: string) => void };
type Shell = { Communities: ShellCommunity[]; Chosen: ShellCommunity | null; Shown: ShellCommunity | null; PageId: string | null; IsCommunityPage: boolean; IsForm: boolean; IsSwitching: boolean; Choose: (Id: string | null) => void; SetPlace: (Next: Place | null) => void };

const Context = createContext<Shell>({ Communities: [], Chosen: null, Shown: null, PageId: null, IsCommunityPage: false, IsForm: false, IsSwitching: false, Choose: () => {}, SetPlace: () => {} });

export function ShellProvider(Props: { Communities: ShellCommunity[]; ActiveId: string | null; children: ReactNode }) {
	const T = useT();
	const Router = useRouter();
	const Path = usePathname();
	const [Place, SetPlace] = useState<Place | null>(null);
	const [Next, SetNext] = useState<string | null>(null);
	const [IsSwitching, Start] = useTransition();
	const Slug = /^\/c\/([^/]+)/.exec(Path)?.[1];
	const Find = (Id: string | null | undefined) => Props.Communities.find((Item) => Item.Id === Id) ?? null;
	const Page = (Slug && Props.Communities.find((Item) => Item.Slug === decodeURIComponent(Slug))) || Find(Place?.Id);
	const Chosen = Find(Props.ActiveId);
	const Choose = (Id: string | null) => {
		if (Place?.OnChoose) {
			if (Id) Place.OnChoose(Id);
			return;
		}
		SetNext(Id);
		Announce(T("Now showing {name}", { name: Find(Id)?.Name ?? T("All my communities") }));
		Start(async () => {
			await SwitchCommunity(Id);
			startTransition(() => (Page || Slug ? Router.push("/home") : Router.refresh()));
		});
	};
	const Value = useMemo<Shell>(() => ({ Communities: Props.Communities, Chosen, Shown: IsSwitching ? Find(Next) : (Page ?? Chosen), PageId: Page?.Id ?? null, IsCommunityPage: Boolean(Slug && Page), IsForm: Boolean(Place?.OnChoose), IsSwitching, Choose, SetPlace }), [Props.Communities, Props.ActiveId, Path, Place, Next, IsSwitching, T]);
	return <Context value={Value}>{Props.children}</Context>;
}

export function useShell() {
	return useContext(Context);
}

export function InCommunity(Props: { Id: string; OnChoose?: (Id: string) => void }) {
	const { SetPlace } = useShell();
	const Choose = useEffectEvent((Id: string) => Props.OnChoose?.(Id));
	const IsForm = Boolean(Props.OnChoose);
	useLayoutEffect(() => {
		SetPlace({ Id: Props.Id, ...(IsForm ? { OnChoose: (Id: string) => Choose(Id) } : {}) });
		return () => SetPlace(null);
	}, [Props.Id, IsForm]);
	return null;
}

export function PageFrame(Props: { children: ReactNode }) {
	const { IsSwitching } = useShell();
	return (
		<>
			{IsSwitching && <div className="space-y-5"><Skeleton className="h-7 w-48" /><Skeleton className="h-24 rounded-lg" /><SkeletonRows Count={4} /></div>}
			<div aria-busy={IsSwitching || undefined} className={Cx(IsSwitching ? "hidden" : "contents")}>{Props.children}</div>
		</>
	);
}
