"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Input, Select } from "@/ui/form";

export function SearchControls(Props: { Text: string; Type: string; CommunityId: string; When: string; Communities: { Id: string; Name: string }[] }) {
	const T = useT();
	const Router = useRouter();
	const [IsPending, Start] = useTransition();
	const [Text, SetText] = useState(Props.Text);
	const Field = useRef<HTMLInputElement>(null);
	useEffect(() => SetText(Props.Text), [Props.Text]);
	const Go = (Changes: Partial<Record<"q" | "type" | "community" | "when", string>>) => {
		const Values = { q: Text.trim(), type: Props.Type, community: Props.CommunityId, when: Props.When, ...Changes };
		const Query = new URLSearchParams(Object.entries(Values).filter(([, Value]) => Value)).toString();
		Start(() => Router.push(Query ? `/search?${Query}` : "/search"));
	};
	return (
		<form role="search" action="/search" onSubmit={(Event) => { Event.preventDefault(); Field.current?.blur(); Go({}); }} className="space-y-3">
			<div className="relative">
				<Search className={Cx("pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted", IsPending && "animate-pulse")} aria-hidden />
				<Input ref={Field} name="q" type="search" enterKeyHint="search" maxLength={200} autoComplete="off" autoFocus={!Props.Text} aria-label={T("Search")} placeholder={T("Try: who can lend me a drill")} value={Text} onChange={(Event) => SetText(Event.target.value)} className="h-12 pr-12 pl-11 text-base pointer-coarse:h-12 [&::-webkit-search-cancel-button]:hidden" />
				{Text && <IconButton Label={T("Clear search")} className="absolute top-1/2 right-1.5 -translate-y-1/2" onClick={() => { SetText(""); Field.current?.focus(); }}><X /></IconButton>}
			</div>
			<div className="grid gap-2 min-[380px]:grid-cols-2 sm:flex">
				<Select aria-label={T("Community")} value={Props.CommunityId} onChange={(Event) => Go({ community: Event.target.value })} className="sm:w-52">
					<option value="">{T("All communities")}</option>
					{Props.Communities.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Name}</option>)}
				</Select>
				<Select aria-label={T("Date")} value={Props.When} onChange={(Event) => Go({ when: Event.target.value })} className="sm:w-52">
					<option value="">{T("Any time")}</option>
					<option value="today">{T("Events today")}</option>
					<option value="tomorrow">{T("Events tomorrow")}</option>
					<option value="weekend">{T("Events this weekend")}</option>
					<option value="week">{T("Events in the next 7 days")}</option>
					<option value="past_week">{T("Posted in the past week")}</option>
					<option value="past_month">{T("Posted in the past month")}</option>
				</Select>
			</div>
		</form>
	);
}
