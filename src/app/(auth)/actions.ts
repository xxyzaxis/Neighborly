"use server";

import { headers } from "next/headers";

import { ClientAddress } from "@/features/account/address";
import { SafeNext, WithNext } from "@/features/account/next";
import { RunAction } from "@/server/action";
import { Auth } from "@/server/auth";
import { RateLimit } from "@/server/ratelimit";
import { FindDemoLink, LimitRegistration, ParseRegistration, RecordTerms } from "@/server/services/account";
import { RequireViewer } from "@/server/session";

export async function Register(Input: { Name: string; Email: string; Password: string; IsAdult: boolean; HasAccepted: boolean; Next: string }) {
	return RunAction(async () => {
		const Values = ParseRegistration(Input);
		await LimitRegistration(await ClientAddress(), Values.Email);
		const Callback = WithNext("/verify", SafeNext(Input.Next));
		const Created = await Auth.api.signUpEmail({ body: { name: Values.Name, email: Values.Email, password: Values.Password, callbackURL: `${Callback}${Callback.includes("?") ? "&" : "?"}done=1` }, headers: await headers() });
		await RecordTerms(Created.user.id);
		return { Email: Values.Email, DemoLink: await FindDemoLink(Created.user.id) };
	});
}

export async function ResendConfirmation() {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		if (Actor.EmailVerified) return { DemoLink: null };
		await RateLimit(`confirm:${Actor.Id}`, 5, 3600);
		await Auth.api.sendVerificationEmail({ body: { email: Actor.Email, callbackURL: "/verify?done=1" }, headers: await headers() });
		return { DemoLink: await FindDemoLink(Actor.Id) };
	});
}
