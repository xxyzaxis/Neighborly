"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { ReadUnread } from "@/app/actions";

type Unread = { Notifications: number; Messages: number };
const Context = createContext<Unread & { Refresh: () => Promise<void> }>({ Notifications: 0, Messages: 0, Refresh: async () => {} });

export function UnreadProvider(Props: { Initial: Unread; children: ReactNode }) {
	const [Counts, SetCounts] = useState(Props.Initial);
	useEffect(() => SetCounts(Props.Initial), [Props.Initial.Notifications, Props.Initial.Messages]);
	useEffect(() => {
		const Desktop = (window as unknown as { NeighborlyDesktop?: { SetUnread: (Count: number) => void } }).NeighborlyDesktop;
		Desktop?.SetUnread(Counts.Notifications + Counts.Messages);
	}, [Counts]);
	const Refresh = async () => {
		if (document.visibilityState !== "visible") return;
		const Outcome = await ReadUnread().catch(() => null);
		if (Outcome?.Ok) SetCounts(Outcome.Data);
	};
	useEffect(() => {
		const Timer = setInterval(Refresh, 45_000);
		const OnVisible = () => void Refresh();
		document.addEventListener("visibilitychange", OnVisible);
		return () => {
			clearInterval(Timer);
			document.removeEventListener("visibilitychange", OnVisible);
		};
	}, []);
	return <Context value={{ ...Counts, Refresh }}>{Props.children}</Context>;
}

export function useUnread() {
	return useContext(Context);
}
