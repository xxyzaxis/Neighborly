"use client";

import { createAuthClient } from "better-auth/react";

export const AuthClient = createAuthClient();

export async function SignOut() {
	await AuthClient.signOut();
	navigator.serviceWorker?.controller?.postMessage("clear");
	location.assign("/");
}
