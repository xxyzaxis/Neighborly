import "server-only";

import { createHmac } from "node:crypto";

import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";

import type { Language } from "@/i18n";
import { DemoPeople } from "@/lib/demo";

import { Auth } from "../auth";
import { Db, Tables } from "../db";
import { Env } from "../env";
import { AppError } from "../errors";

export async function EnterDemo(Key: string, Language: Language) {
	const Person = DemoPeople.find((Item) => Item.Key === Key);
	if (!Env.PUBLIC_DEMO || !Person) throw new AppError("Not found.", "not_found");
	const UserId = `demo-${Person.Key}`;
	await Db.update(Tables.Profiles).set({ Language: Person.Language ?? Language }).where(eq(Tables.Profiles.UserId, UserId));
	const Context = await Auth.$context;
	const Session = await Context.internalAdapter.createSession(UserId, undefined, { userAgent: (await headers()).get("user-agent")?.slice(0, 300) ?? "" });
	const Signature = createHmac("sha256", Context.secret).update(Session.token).digest("base64");
	const { name: Name, attributes: Attributes } = Context.authCookies.sessionToken;
	(await cookies()).set(Name, `${Session.token}.${Signature}`, { httpOnly: true, path: "/", secure: Attributes.secure, sameSite: "lax", maxAge: 86_400 });
	(await cookies()).delete("community");
}
