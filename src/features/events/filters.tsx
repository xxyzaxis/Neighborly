"use client";

import { HandHelping, UserCheck, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { useT } from "@/i18n/client";
import { EventCategories } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Select } from "@/ui/form";

export function EventFilters(Props: { Communities: { Id: string; Name: string }[] }) {
	const T = useT();
	const Router = useRouter();
	const Path = usePathname();
	const Current = useSearchParams();
	const [IsLoading, Start] = useTransition();
	const Change = (Changes: Record<string, string | null>) => {
		const Next = new URLSearchParams(Current);
		Next.delete("after");
		for (const [Name, Value] of Object.entries(Changes)) if (Value) Next.set(Name, Value);
		else Next.delete(Name);
		Start(() => Router.replace(`${Path}?${Next}`, { scroll: false }));
	};
	const Toggle = (Name: string, Label: string, Icon: React.ReactNode) => {
		const IsOn = Current.get(Name) === "1";
		return <button type="button" aria-pressed={IsOn} onClick={() => Change({ [Name]: IsOn ? null : "1" })} className={Cx("inline-flex min-h-10 min-w-0 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors pointer-coarse:h-11 [&_svg]:size-4", IsOn ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>{Icon}{Label}</button>;
	};
	const HasAny = ["category", "community", "going", "volunteers"].some((Name) => Current.has(Name));
	return (
		<div role="group" aria-label={T("Filter events")} aria-busy={IsLoading} className={Cx("grid grid-cols-2 gap-2 transition-opacity sm:flex sm:flex-wrap sm:items-center", IsLoading && "opacity-60")}>
			<Select aria-label={T("Category")} value={Current.get("category") ?? ""} onChange={(Event) => Change({ category: Event.target.value })} className={Cx("sm:w-44", Props.Communities.length < 2 && "col-span-2")}>
				<option value="">{T("All categories")}</option>
				{Object.entries(EventCategories).map(([Value, Label]) => <option key={Value} value={Value}>{T(Label)}</option>)}
			</Select>
			{Props.Communities.length > 1 && (
				<Select aria-label={T("Community")} value={Current.get("community") ?? ""} onChange={(Event) => Change({ community: Event.target.value })} className="sm:w-48">
					<option value="">{T("All communities")}</option>
					{Props.Communities.map((Community) => <option key={Community.Id} value={Community.Id}>{Community.Name}</option>)}
				</Select>
			)}
			{Toggle("going", T("My events"), <UserCheck aria-hidden />)}
			{Toggle("volunteers", T("Volunteers"), <HandHelping aria-hidden />)}
			{HasAny && <Button Kind="ghost" Icon={<X aria-hidden />} onClick={() => Change({ category: null, community: null, going: null, volunteers: null })} className="col-span-2">{T("Clear filters")}</Button>}
		</div>
	);
}
