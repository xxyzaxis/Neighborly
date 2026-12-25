"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Cx } from "@/ui/cx";
import { Input } from "@/ui/form";

export function QueryField(Props: { Label: string; className?: string }) {
	const Router = useRouter();
	const Path = usePathname();
	const Current = useSearchParams();
	const [Text, SetText] = useState(Current.get("q") ?? "");
	const [IsPending, Start] = useTransition();
	const Timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(Timer.current), []);
	const Go = (Value: string, Delay: number) => {
		clearTimeout(Timer.current);
		Timer.current = setTimeout(() => {
			const Next = new URLSearchParams(Current);
			Next.delete("page");
			if (Value.trim()) Next.set("q", Value.trim());
			else Next.delete("q");
			Start(() => Router.replace(`${Path}?${Next}`, { scroll: false }));
		}, Delay);
	};
	return (
		<form role="search" onSubmit={(Event) => { Event.preventDefault(); Go(Text, 0); }} className={Cx("relative", IsPending && "opacity-70", Props.className)}>
			<Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
			<Input type="search" aria-label={Props.Label} placeholder={Props.Label} value={Text} className="pl-10" onChange={(Event) => { SetText(Event.target.value); Go(Event.target.value, 300); }} />
		</form>
	);
}
