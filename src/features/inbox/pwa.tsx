"use client";

import { useEffect, useSyncExternalStore } from "react";

import { useT } from "@/i18n/client";
import { useUnread } from "@/ui/shell/unread";
import { useToast } from "@/ui/toast";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const Listeners = new Set<() => void>();
let Prompt: InstallPrompt | null = null;

function SetPrompt(Next: InstallPrompt | null) {
	Prompt = Next;
	for (const Listener of Listeners) Listener();
}

export function useInstallPrompt() {
	const Current = useSyncExternalStore((Listener) => {
		Listeners.add(Listener);
		return () => void Listeners.delete(Listener);
	}, () => Prompt, () => null);
	if (!Current) return null;
	return async () => {
		await Current.prompt();
		await Current.userChoice;
		SetPrompt(null);
	};
}

export function IsInstalled() {
	return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function Pwa() {
	const T = useT();
	const ShowToast = useToast();
	const { Messages, Notifications } = useUnread();
	useEffect(() => {
		const Badges = navigator as { setAppBadge?: (Count: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
		const Total = Messages + Notifications;
		void (Total > 0 ? Badges.setAppBadge?.(Total) : Badges.clearAppBadge?.())?.catch(() => null);
	}, [Messages, Notifications]);
	useEffect(() => {
		const OnPrompt = (Event: Event) => {
			Event.preventDefault();
			SetPrompt(Event as InstallPrompt);
		};
		const OnInstalled = () => SetPrompt(null);
		window.addEventListener("beforeinstallprompt", OnPrompt);
		window.addEventListener("appinstalled", OnInstalled);
		return () => {
			window.removeEventListener("beforeinstallprompt", OnPrompt);
			window.removeEventListener("appinstalled", OnInstalled);
		};
	}, []);
	useEffect(() => {
		if (!("serviceWorker" in navigator)) return;
		let IsReloading = false;
		let WantsReload = false;
		const OnControl = () => {
			if (!WantsReload || IsReloading) return;
			IsReloading = true;
			location.reload();
		};
		const Offer = (Waiting: ServiceWorker | null) => {
			if (Waiting && navigator.serviceWorker.controller) ShowToast(T("A new version of Neighborly is ready."), { Action: { Label: T("Reload"), OnSelect: () => {
				WantsReload = true;
				Waiting.postMessage("update");
			} } });
		};
		const Start = async () => {
			const Registration = await navigator.serviceWorker.register(`/sw.js?lang=${T.Language}${process.env.NODE_ENV === "production" ? "" : "&cache=0"}`, { updateViaCache: "none" });
			Offer(Registration.waiting);
			Registration.addEventListener("updatefound", () => {
				const Fresh = Registration.installing;
				Fresh?.addEventListener("statechange", () => Fresh.state === "installed" && Offer(Fresh));
			});
			const Subscription = await Registration.pushManager?.getSubscription();
			if (Subscription && !sessionStorage.getItem("push-synced")) {
				const Answer = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Subscription) });
				if (Answer.ok) sessionStorage.setItem("push-synced", "1");
			}
		};
		navigator.serviceWorker.addEventListener("controllerchange", OnControl);
		void Start().catch(() => null);
		return () => navigator.serviceWorker.removeEventListener("controllerchange", OnControl);
	}, [T.Language]);
	return null;
}
