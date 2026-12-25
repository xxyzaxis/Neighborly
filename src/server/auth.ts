import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";

import { Db, Tables } from "./db";
import { QueueEmail } from "./email";
import { Env } from "./env";
import { AdmitConfirmed } from "./services/admission";

export const Auth = betterAuth({
	appName: "Neighborly",
	baseURL: Env.APP_URL,
	secret: Env.AUTH_SECRET,
	disabledPaths: ["/sign-up/email", "/update-user", "/change-email", "/change-password", ...(Env.PUBLIC_DEMO ? ["/sign-in/email", "/sign-in/social", "/link-social", "/request-password-reset", "/reset-password", "/send-verification-email", "/verify-email"] : [])],
	database: drizzleAdapter(Db, { provider: "pg", schema: { user: Tables.user, session: Tables.session, account: Tables.account, verification: Tables.verification, rateLimit: Tables.rateLimit } }),
	emailAndPassword: {
		enabled: true,
		autoSignIn: false,
		minPasswordLength: 10,
		maxPasswordLength: 128,
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user: Person, url }) => {
			await QueueEmail(Person.id, Person.email, { Urgency: "account", Subject: "Reset your Neighborly password", Intro: "Someone asked to reset the password for this account. If it was you, choose a new one below. The link works for one hour.", Action: "Choose a new password", Url: url, Outro: "If you did not ask for this, ignore this email. Your password stays the same." });
		},
		onPasswordReset: async ({ user: Person }) => {
			await Db.update(Tables.user).set({ emailVerified: true }).where(eq(Tables.user.id, Person.id));
			await AdmitConfirmed(Person.id);
			await QueueEmail(Person.id, Person.email, { Urgency: "account", Subject: "Your Neighborly password was changed", Intro: "The password for your account was just changed and all other devices were signed out.", Action: "Review security settings", Url: `${Env.APP_URL}/settings/security`, Outro: "If this was not you, reset your password right away and write to our support." });
		},
		onExistingUserSignUp: async ({ user: Person }) => {
			await QueueEmail(Person.id, Person.email, { Urgency: "account", Subject: "You already have a Neighborly account", Intro: "Someone tried to create an account with this email, but you already have one. Sign in, or choose a new password if you forgot yours.", Action: "Sign in", Url: `${Env.APP_URL}/login`, Outro: "If this was not you, ignore this email. Nothing has changed." });
		},
	},
	user: { changeEmail: { enabled: true } },
	emailVerification: {
		sendOnSignUp: true,
		autoSignInAfterVerification: true,
		afterEmailVerification: async (Person) => {
			await AdmitConfirmed(Person.id);
		},
		sendVerificationEmail: async ({ user: Person, url }) => {
			const [Current] = await Db.select({ Email: Tables.user.email }).from(Tables.user).where(eq(Tables.user.id, Person.id));
			if (Current && Current.Email !== Person.email) {
				await QueueEmail(Person.id, Person.email, { Urgency: "account", Subject: "Confirm your new email for Neighborly", Intro: "You asked to use this address for your Neighborly account. Confirm it below. Until then, your old address stays in use. The link works for one hour.", Action: "Confirm new email", Url: url, Outro: "If you did not ask for this, ignore this email. Nothing will change." });
				return;
			}
			await QueueEmail(Person.id, Person.email, { Urgency: "account", Subject: "Confirm your email for Neighborly", Intro: "Confirm your email so you can post, comment, and message your neighbors.", Action: "Confirm email", Url: url, Outro: "If you did not create an account, ignore this email." });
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
			update: {
				after: async (Person) => {
					if (Person.emailVerified) await AdmitConfirmed(Person.id);
				},
			},
			create: {
				after: async (Person, Context) => {
					const Incoming = Context?.headers;
					const Chosen = /(?:^|;\s*)language=(sk|en)/.exec(Incoming?.get("cookie") ?? "")?.[1] ?? (/^(sk|cs)/i.test(Incoming?.get("accept-language") ?? "") ? "sk" : "en");
					await Db.insert(Tables.Profiles).values({ UserId: Person.id, Language: Chosen }).onConflictDoNothing();
				},
			},
		},
	},
	plugins: [nextCookies()],
});
