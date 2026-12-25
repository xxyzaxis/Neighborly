"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";

import { RunAction } from "@/server/action";
import { Db, Tables } from "@/server/db";
import { ListMyCommunities } from "@/server/permissions";
import { GetViewer, RequireViewer } from "@/server/session";
import { CountUnread } from "@/server/shell";

export async function SwitchCommunity(CommunityId: string | null) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		const Jar = await cookies();
		const IsMine = (await ListMyCommunities(Actor.Id)).some((Community) => Community.Id === CommunityId);
		if (CommunityId && IsMine) Jar.set("community", CommunityId, { maxAge: 31_536_000, sameSite: "lax", httpOnly: true, path: "/" });
		else Jar.delete("community");
	});
}

export async function SetLanguage(Language: "en" | "sk") {
	return RunAction(async () => {
		const Chosen = Language === "sk" ? "sk" : "en";
		(await cookies()).set("language", Chosen, { maxAge: 31_536_000, sameSite: "lax", path: "/" });
		const Actor = await GetViewer();
		if (Actor) await Db.update(Tables.Profiles).set({ Language: Chosen }).where(eq(Tables.Profiles.UserId, Actor.Id));
	});
}

export async function SetTheme(Theme: "system" | "light" | "dark") {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		await Db.update(Tables.Profiles).set({ Theme: ["light", "dark"].includes(Theme) ? Theme : "system" }).where(eq(Tables.Profiles.UserId, Actor.Id));
	});
}

export async function ReadUnread() {
	return RunAction(async () => CountUnread((await RequireViewer()).Id));
}
