import "server-only";

import { z } from "zod";

const Optional = z.string().optional().transform((Value) => Value || undefined);

const Schema = z.object({
	DATABASE_URL: z.string().min(1),
	APP_URL: z.url().default("http://localhost:3000"),
	AUTH_SECRET: z.string().min(24),
	CRON_SECRET: Optional,
	GOOGLE_CLIENT_ID: Optional,
	GOOGLE_CLIENT_SECRET: Optional,
	APPLE_CLIENT_ID: Optional,
	APPLE_CLIENT_SECRET: Optional,
	SMTP_URL: Optional,
	EMAIL_FROM: z.string().default("Neighborly <hello@example.com>"),
	STORAGE_DIR: z.string().default("./storage"),
	STRIPE_SECRET_KEY: Optional,
	STRIPE_WEBHOOK_SECRET: Optional,
	VAPID_PUBLIC_KEY: Optional,
	VAPID_PRIVATE_KEY: Optional,
	VAPID_SUBJECT: z.string().default("mailto:hello@example.com"),
	ANTHROPIC_API_KEY: Optional,
	MAP_STYLE_URL: z.string().default("https://tiles.openfreemap.org/styles/positron"),
	MAP_STYLE_DARK_URL: z.string().default("https://tiles.openfreemap.org/styles/dark"),
	APPLE_TEAM_ID: Optional,
	ANDROID_CERT_FINGERPRINTS: Optional,
	DEMO_MODE: z.string().optional().transform((Value) => Value === "true"),
	PUBLIC_DEMO: z.string().optional().transform((Value) => Value === "true"),
	DEMO_MAIL: z.string().optional().transform((Value) => Value === "true"),
});

export const Env = Schema.parse(process.env);
