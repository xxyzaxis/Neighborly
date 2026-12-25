import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { Db, Tables } from "./db";
import { QueueEmail } from "./email";
import { Env } from "./env";

export const Auth = betterAuth({
	appName: "Neighborly",
	baseURL: Env.APP_URL,
	secret: Env.AUTH_SECRET,
	database: drizzleAdapter(Db, { provider: "pg", schema: { user: Tables.user, session: Tables.session, account: Tables.account, verification: Tables.verification, rateLimit: Tables.rateLimit } }),
	emailAndPassword: {
		enabled: true,
		minPasswordLength: 10,
		maxPasswordLength: 128,
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user: Person, url }) => {
			await QueueEmail(Person.id, Person.email, { Subject: "Reset your Neighborly password", Intro: "Someone asked to reset the password for this account. If it was you, choose a new one below. The link works for one hour.", Action: "Choose a new password", Url: url, Outro: "If you did not ask for this, ignore this email. Your password stays the same." });
		},
	},
	emailVerification: {
		sendOnSignUp: true,
		autoSignInAfterVerification: true,
		sendVerificationEmail: async ({ user: Person, url }) => {
			await QueueEmail(Person.id, Person.email, { Subject: "Confirm your email for Neighborly", Intro: "Confirm your email so you can post, comment, and message your neighbors.", Action: "Confirm email", Url: url, Outro: "If you did not create an account, ignore this email." });
		},
	},
	socialProviders: {
		...(Env.GOOGLE_CLIENT_ID && Env.GOOGLE_CLIENT_SECRET ? { google: { clientId: Env.GOOGLE_CLIENT_ID, clientSecret: Env.GOOGLE_CLIENT_SECRET } } : {}),
		...(Env.APPLE_CLIENT_ID && Env.APPLE_CLIENT_SECRET ? { apple: { clientId: Env.APPLE_CLIENT_ID, clientSecret: Env.APPLE_CLIENT_SECRET } } : {}),
	},
	trustedOrigins: ["https://appleid.apple.com"],
	session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
	rateLimit: { enabled: !Env.DEMO_MODE, storage: "database" },
	databaseHooks: {
		user: {
			create: {
				after: async (Person) => {
					await Db.insert(Tables.Profiles).values({ UserId: Person.id }).onConflictDoNothing();
				},
			},
		},
	},
	plugins: [nextCookies()],
});
