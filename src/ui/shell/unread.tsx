"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { ReadUnread } from "@/app/actions";
import { usePolling } from "@/features/inbox/polling";

type Unread = { Notifications: number; Messages: number };
const Context = createContext<Unread & { Refresh: () => Promise<void> }>({ Notifications: 0, Messages: 0, Refresh: async () => {} });

export function UnreadProvider(Props: { Initial: Unread; children: ReactNode }) {
	const [Counts, SetCounts] = useState(Props.Initial);
	const LastUsed = useRef(0);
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
		const Note = () => {
			LastUsed.current = Date.now();
		};
		const Events = ["pointerdown", "keydown", "scroll"] as const;
		Note();
		for (const Name of Events) window.addEventListener(Name, Note, { passive: true });
		return () => Events.forEach((Name) => window.removeEventListener(Name, Note));
	}, []);
	usePolling(Refresh, () => (Date.now() - LastUsed.current < 180_000 ? 12_000 : 60_000));
	return <Context value={{ ...Counts, Refresh }}>{Props.children}</Context>;
}

export function useUnread() {
	return useContext(Context);
}
