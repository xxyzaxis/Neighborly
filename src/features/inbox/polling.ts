"use client";

import { useEffect, useEffectEvent } from "react";

import type { Result } from "@/server/errors";

export function usePolling(Work: () => Promise<unknown>, Delay: () => number) {
	const Tick = useEffectEvent(Work);
	const Wait = useEffectEvent(Delay);
	useEffect(() => {
		let Timer: ReturnType<typeof setTimeout> | undefined;
		let IsStopped = false;
		const Plan = () => {
			clearTimeout(Timer);
			if (IsStopped || document.visibilityState !== "visible") return;
			Timer = setTimeout(async () => {
				await Tick();
				Plan();
			}, Wait());
		};
		const OnVisible = async () => {
			clearTimeout(Timer);
			if (document.visibilityState !== "visible") return;
			await Tick();
			Plan();
		};
		Plan();
		document.addEventListener("visibilitychange", OnVisible);
		window.addEventListener("online", OnVisible);
		return () => {
			IsStopped = true;
			clearTimeout(Timer);
			document.removeEventListener("visibilitychange", OnVisible);
			window.removeEventListener("online", OnVisible);
		};
	}, []);
}

export async function Fetch<Data>(Path: string): Promise<Data | null> {
	const Outcome = await fetch(Path, { cache: "no-store" }).then((Answer) => Answer.json() as Promise<Result<Data>>).catch(() => null);
	return Outcome?.Ok ? Outcome.Data : null;
}
