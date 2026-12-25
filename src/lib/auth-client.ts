"use client";

import { createAuthClient } from "better-auth/react";

export const AuthClient = createAuthClient();

export async function SignOut() {
	await AuthClient.signOut();
	navigator.serviceWorker?.controller?.postMessage("clear");
	try {
		for (const Key of Object.keys(localStorage)) if (Key.startsWith("draft:")) localStorage.removeItem(Key);
		sessionStorage.clear();
	} catch {}
	location.assign("/");
}
