"use client";

import { Check, ListFilter } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useT } from "@/i18n/client";
import { PostCategories, type PostCategory } from "@/lib/catalog";
import { Cx } from "@/ui/cx";
import { Menu, type MenuItem } from "@/ui/menu";

export function CategoryFilter(Props: { Base: string; Mode: string; Category: PostCategory | null }) {
	const T = useT();
	const Router = useRouter();
	const [IsPending, Start] = useTransition();
	const Go = (Category: PostCategory | null) => {
		const Query = new URLSearchParams([...(Props.Mode === "for_you" ? [] : [["mode", Props.Mode]]), ...(Category ? [["category", Category]] : [])]).toString();
		Start(() => Router.push(Query ? `${Props.Base}?${Query}` : Props.Base, { scroll: false }));
	};
	const Blank = <span className="size-4" />;
	const Items: MenuItem[] = [
		{ Label: T("All categories"), Icon: Props.Category ? Blank : <Check />, IsChecked: !Props.Category, OnSelect: () => Go(null) },
		"divider",
		...(Object.keys(PostCategories) as PostCategory[]).map((Name): MenuItem => ({ Label: T(PostCategories[Name]), Icon: Props.Category === Name ? <Check /> : Blank, IsChecked: Props.Category === Name, OnSelect: () => Go(Name) })),
	];
	return (
		<Menu
			Label={Props.Category ? T("Category: {name}", { name: T(PostCategories[Props.Category]) }) : T("Filter by category")}
			Items={Items}
			Width="w-56"
			TriggerClass={Cx("flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors pointer-coarse:h-11 [&_svg]:size-4", Props.Category ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-hover hover:text-ink", IsPending && "opacity-60")}
			Trigger={<><ListFilter aria-hidden /><span className={Props.Category ? undefined : "max-sm:sr-only"}>{Props.Category ? T(PostCategories[Props.Category]) : T("Category")}</span></>}
		/>
	);
}
