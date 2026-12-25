"use server";

import { RunAction } from "@/server/action";
import { MarkAllRead, SaveDigest, SavePreference, SetNotificationRead } from "@/server/services/notifications";
import { RequireViewer } from "@/server/session";

export async function SetNotificationReadAction(NotificationId: string, IsRead: boolean) {
	return RunAction(async () => SetNotificationRead(await RequireViewer(), NotificationId, IsRead));
}

export async function MarkAllReadAction() {
	return RunAction(async () => MarkAllRead(await RequireViewer()));
}

export async function SavePreferenceAction(Input: Parameters<typeof SavePreference>[1]) {
	return RunAction(async () => SavePreference((await RequireViewer()).Id, Input));
}

export async function SaveDigestAction(Frequency: "off" | "daily" | "weekly") {
	return RunAction(async () => SaveDigest((await RequireViewer()).Id, Frequency));
}
