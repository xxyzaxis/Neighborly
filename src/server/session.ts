import "server-only";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { Language } from "@/i18n";

import { Auth } from "./auth";
import { Db, Tables } from "./db";
import { AppError } from "./errors";

export type Viewer = {
	Id: string;
	Name: string;
	Email: string;
	EmailVerified: boolean;
	Image: string | null;
	Language: Language;
	Theme: "system" | "light" | "dark";
	Interests: string[];
	PlaceId: string | null;
	PlatformRole: "user" | "support" | "moderator" | "admin";
	OnboardedAt: Date | null;
	SuspendedUntil: Date | null;
	SuspendedReason: string | null;
	AnalyticsConsent: boolean;
};

export async function LoadViewer(UserId: string): Promise<Viewer | null> {
	const [Row] = await Db.select().from(Tables.user).innerJoin(Tables.Profiles, eq(Tables.Profiles.UserId, Tables.user.id)).where(eq(Tables.user.id, UserId));
	if (!Row) return null;
	return {
		Id: Row.user.id,
		Name: Row.user.name,
		Email: Row.user.email,
		EmailVerified: Row.user.emailVerified,
		Image: Row.user.image,
		Language: Row.profiles.Language === "sk" ? "sk" : "en",
		Theme: Row.profiles.Theme === "light" || Row.profiles.Theme === "dark" ? Row.profiles.Theme : "system",
		Interests: Row.profiles.Interests,
		PlaceId: Row.profiles.PlaceId,
		PlatformRole: Row.profiles.PlatformRole,
		OnboardedAt: Row.profiles.OnboardedAt,
		SuspendedUntil: Row.profiles.SuspendedUntil,
		SuspendedReason: Row.profiles.SuspendedReason,
		AnalyticsConsent: Row.profiles.AnalyticsConsent,
	};
}

export const GetViewer = cache(async () => {
	const Current = await Auth.api.getSession({ headers: await headers() });
	return Current ? LoadViewer(Current.user.id) : null;
});

export async function RequireViewer() {
	const Current = await GetViewer();
	if (!Current) throw new AppError("Sign in to continue.", "unauthenticated");
	return Current;
}

export async function RequirePageViewer() {
	const Current = await GetViewer();
	if (!Current) {
		const Path = (await headers()).get("x-path");
		if (Path && /^\/(communities|organizations|directory)\/new(\?|$)/.test(Path)) redirect(`/register?next=${encodeURIComponent(Path)}`);
		redirect(Path ? `/login?next=${encodeURIComponent(Path)}` : "/login");
	}
	return Current;
}
