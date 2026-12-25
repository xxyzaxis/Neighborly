"use client";

import { BellRing, Download, MailX, Share, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { SaveDigestAction, SavePreferenceAction } from "@/app/(app)/notifications/actions";
import { useT } from "@/i18n/client";
import { NotificationKinds } from "@/lib/catalog";
import type { Preferences } from "@/server/services/notifications";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/display";
import { Choices, Switch } from "@/ui/form";
import { useAction, useToast } from "@/ui/toast";

import { IsInstalled, useInstallPrompt } from "./pwa";

type DeviceState = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";
type Channel = "InApp" | "Push" | "Email";

function IsApplePhone() {
	return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function DecodeKey(Key: string) {
	return Uint8Array.from(atob(Key.replace(/-/g, "+").replace(/_/g, "/")), (Character) => Character.charCodeAt(0));
}

export function NotificationSettings(Props: { Initial: Preferences }) {
	const T = useT();
	const { Run } = useAction();
	const [Kinds, SetKinds] = useState(Props.Initial.Kinds);
	const [Digest, SetDigest] = useState(Props.Initial.Digest);
	const Change = async (Kind: Preferences["Kinds"][number]["Kind"], Channel: Channel, IsOn: boolean) => {
		const Paint = (Value: boolean) => SetKinds((All) => All.map((Row) => (Row.Kind === Kind ? { ...Row, [Channel]: Value } : Row)));
		Paint(IsOn);
		if (!(await Run(() => SavePreferenceAction({ Kind, Channel, IsOn }))).Ok) Paint(!IsOn);
	};
	const ChangeDigest = async (Next: Preferences["Digest"]) => {
		const Before = Digest;
		SetDigest(Next);
		if (!(await Run(() => SaveDigestAction(Next), { Success: T("Saved.") })).Ok) SetDigest(Before);
	};
	const Channels: { Key: Channel; Label: string }[] = [{ Key: "InApp", Label: T("In app") }, { Key: "Push", Label: T("Push") }, { Key: "Email", Label: T("Email") }];
	return (
		<div className="space-y-10">
			<section aria-labelledby="device">
				<h2 id="device" className="mb-1 text-lg">{T("This device")}</h2>
				<Device PushKey={Props.Initial.PushKey} />
				<Install />
			</section>
			<section aria-labelledby="summary">
				<h2 id="summary" className="text-lg">{T("Neighborhood summary")}</h2>
				<p className="mt-1 mb-3 max-w-prose text-muted">{T("One email with announcements, events, answers, and listings that fit you. Nothing is sent when there is nothing to say.")} <Link href="/notifications/digest" className="font-medium text-brand-ink hover:underline">{T("See the current one")}</Link></p>
				<Choices Label={T("How often")} Selected={[Digest]} OnChange={([Next]) => Next && Next !== Digest && void ChangeDigest(Next)} Options={[{ Value: "weekly", Label: T("Friday mornings") }, { Value: "daily", Label: T("Every morning") }, { Value: "off", Label: T("Never") }]} />
				{!Props.Initial.HasEmail && <Notice className="mt-4" Icon={<MailX />}>{T("Email is not set up on this server yet, so nothing is sent. Your choices are saved.")}</Notice>}
			</section>
			<section aria-labelledby="kinds">
				<h2 id="kinds" className="text-lg">{T("Kinds of notifications")}</h2>
				<p className="mt-1 mb-3 max-w-prose text-muted">{T("Emails go out only if you have not seen the notification in the app after a while. Urgent alerts always appear in the app.")}</p>
				<table className="w-full border-collapse">
					<thead>
						<tr className="border-b border-line text-sm text-muted">
							<th scope="col" className="py-2 text-left font-normal"><span className="sr-only">{T("Kind")}</span></th>
							{Channels.map((Item) => <th key={Item.Key} scope="col" className="w-16 py-2 text-center font-normal sm:w-20">{Item.Label}</th>)}
						</tr>
					</thead>
					<tbody>
						{Kinds.map((Row) => (
							<tr key={Row.Kind} className="border-b border-line">
								<th scope="row" className="py-1 pr-3 text-left font-medium">{T(NotificationKinds[Row.Kind])}</th>
								{Channels.map((Item) => {
									const IsLocked = (Row.Kind === "moderation" || Row.Kind === "message") && Item.Key === "InApp";
									return (
										<td key={Item.Key} className="p-0 text-center">
											<label className="inline-flex size-11 cursor-pointer items-center justify-center" title={IsLocked ? T("Always on") : undefined}>
												<input type="checkbox" className="size-[18px] accent-brand disabled:opacity-50" checked={Row[Item.Key]} disabled={IsLocked} aria-label={`${T(NotificationKinds[Row.Kind])}, ${Item.Label}`} onChange={(Event) => void Change(Row.Kind, Item.Key, Event.target.checked)} />
											</label>
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
				<p className="mt-3 text-sm text-muted">{T("Messages show up under Messages instead of the notification list.")}</p>
			</section>
		</div>
	);
}

function Device(Props: { PushKey: string | null }) {
	const T = useT();
	const ShowToast = useToast();
	const [State, SetState] = useState<DeviceState>("loading");
	const [IsWorking, SetIsWorking] = useState(false);
	useEffect(() => {
		const Look = async (): Promise<DeviceState> => {
			if (!("PushManager" in window) || !("serviceWorker" in navigator)) return IsApplePhone() && !IsInstalled() ? "needs-install" : "unsupported";
			if (Notification.permission === "denied") return "denied";
			const Registration = await navigator.serviceWorker.getRegistration();
			return (await Registration?.pushManager.getSubscription()) ? "on" : "off";
		};
		void Look().then(SetState, () => SetState("unsupported"));
	}, []);
	const TurnOn = async () => {
		if ((await Notification.requestPermission()) !== "granted") return SetState(Notification.permission === "denied" ? "denied" : "off");
		const Registration = await navigator.serviceWorker.ready;
		const Subscription = await Registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: DecodeKey(Props.PushKey!) });
		const Outcome = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Subscription) }).then((Answer) => Answer.json());
		if (!Outcome.Ok) {
			await Subscription.unsubscribe();
			return ShowToast(Outcome.Error, { Kind: "error" });
		}
		SetState("on");
		ShowToast(T("Push notifications are on for this device."));
	};
	const TurnOff = async () => {
		const Subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
		if (Subscription) {
			await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: Subscription.endpoint }) });
			await Subscription.unsubscribe();
		}
		SetState("off");
	};
	const Toggle = async (IsOn: boolean) => {
		SetIsWorking(true);
		await (IsOn ? TurnOn() : TurnOff()).catch(() => ShowToast(T("Your browser could not change this. Try again."), { Kind: "error" }));
		SetIsWorking(false);
	};
	if (!Props.PushKey) return <p className="flex items-center gap-2.5 py-2 text-muted"><BellRing className="size-[18px] shrink-0" aria-hidden />{T("Push notifications are not available on this server yet.")}</p>;
	const Hints: Record<DeviceState, string> = {
		loading: T("Alerts even when Neighborly is closed."),
		on: T("Alerts even when Neighborly is closed."),
		off: T("Alerts even when Neighborly is closed."),
		denied: T("Notifications are blocked for this site. Allow them in your browser settings, then come back."),
		unsupported: T("This browser does not support push notifications."),
		"needs-install": T("On iPhone and iPad, add Neighborly to your home screen first. Then you can turn this on."),
	};
	return <Switch Label={T("Push notifications")} Hint={Hints[State]} Checked={State === "on"} IsDisabled={IsWorking || (State !== "on" && State !== "off")} OnChange={Toggle} />;
}

function Install() {
	const T = useT();
	const Prompt = useInstallPrompt();
	const [IsApple, SetIsApple] = useState(false);
	useEffect(() => SetIsApple(IsApplePhone() && !IsInstalled()), []);
	if (Prompt) {
		return (
			<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-sunken px-4 py-3.5">
				<Smartphone className="size-[18px] shrink-0 text-brand" aria-hidden />
				<p className="min-w-0 flex-1 basis-48">{T("Install Neighborly to open it from your home screen or taskbar.")}</p>
				<Button Size="sm" Icon={<Download />} onClick={() => void Prompt()}>{T("Install")}</Button>
			</div>
		);
	}
	if (!IsApple) return null;
	return (
		<div className="mt-3 rounded-lg bg-sunken px-4 py-3.5">
			<p className="font-medium">{T("Add Neighborly to your home screen")}</p>
			<ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-ink/85">
				<li>{T("Open this page in Safari and tap Share")} <Share className="inline size-4 align-[-3px]" aria-hidden /></li>
				<li>{T("Choose Add to Home Screen")}</li>
				<li>{T("Open Neighborly from the new icon")}</li>
			</ol>
		</div>
	);
}
