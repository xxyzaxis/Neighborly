"use server";

import { and, desc, eq, like } from "drizzle-orm";
import { headers } from "next/headers";

import { ClientAddress } from "@/features/account/address";
import { SafeNext, WithNext } from "@/features/account/next";
import { RunAction } from "@/server/action";
import { Auth } from "@/server/auth";
import { Db, Tables } from "@/server/db";
import { Env } from "@/server/env";
import { LimitRegistration, ParseRegistration, RecordTerms } from "@/server/services/account";

export async function Register(Input: { Name: string; Email: string; Password: string; IsAdult: boolean; HasAccepted: boolean; Next: string }) {
	return RunAction(async () => {
		const Values = ParseRegistration(Input);
		await LimitRegistration(await ClientAddress(), Values.Email);
		const Callback = WithNext("/verify", SafeNext(Input.Next));
		const Created = await Auth.api.signUpEmail({ body: { name: Values.Name, email: Values.Email, password: Values.Password, callbackURL: `${Callback}${Callback.includes("?") ? "&" : "?"}done=1` }, headers: await headers() });
		await RecordTerms(Created.user.id);
		if (!Env.DEMO_MODE || Env.SMTP_URL) return { Email: Values.Email, DemoLink: null };
		const [Mail] = await Db.select({ Text: Tables.EmailOutbox.Text })
			.from(Tables.EmailOutbox)
			.innerJoin(Tables.user, eq(Tables.user.email, Tables.EmailOutbox.ToAddress))
			.where(and(eq(Tables.user.id, Created.user.id), like(Tables.EmailOutbox.Text, "%/verify-email?token=%")))
			.orderBy(desc(Tables.EmailOutbox.CreatedAt))
			.limit(1);
		return { Email: Values.Email, DemoLink: /https?:\/\/\S+\/verify-email\S+/.exec(Mail?.Text ?? "")?.[0] ?? null };
	});
}
