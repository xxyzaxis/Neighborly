"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";

import { RunAction } from "@/server/action";
import { Auth } from "@/server/auth";
import { AppError } from "@/server/errors";
import { RateLimit } from "@/server/ratelimit";
import { AcceptTerms, ChangePassword, DeleteAccount, FinishOnboarding, PrepareEmailChange, RemoveConnection, RevokeOtherSessions, RevokeSession } from "@/server/services/account";
import { JoinCommunity } from "@/server/services/communities";
import { FollowIntent } from "@/server/services/intent";
import { AcceptInvitation } from "@/server/services/invitations";
import { FindNearestPlace, SearchPlaces, SetPlace } from "@/server/services/places";
import { ListMorePosts, SetBlock, SetFollow, SetMute, UpdatePrivacy, UpdateProfile } from "@/server/services/profiles";
import { CreateTicket } from "@/server/services/support";
import { GetViewer, RequireViewer } from "@/server/session";

import { ClientAddress } from "./address";
import { SafeNext } from "./next";

async function CurrentSessionId() {
	const Current = await Auth.api.getSession({ headers: await headers() });
	if (!Current) throw new AppError("Sign in to continue.", "unauthenticated");
	return Current.session.id;
}

async function Remember(Step: string) {
	(await cookies()).set("onboarding", Step, { maxAge: 2_592_000, sameSite: "lax", httpOnly: true, path: "/onboarding" });
}

export async function FindPlaces(Query: string) {
	return RunAction(async () => {
		await RateLimit(`places:${(await GetViewer())?.Id ?? (await ClientAddress())}`, 400, 600);
		return SearchPlaces(Query);
	});
}

export async function LocateMe(Position: { Lat: number; Lng: number }) {
	return RunAction(async () => FindNearestPlace(await RequireViewer(), Position));
}

export async function SavePlace(PlaceId: string | null) {
	return RunAction(async () => {
		await SetPlace(await RequireViewer(), PlaceId);
		await Remember("communities");
		revalidatePath("/settings", "layout");
	});
}

export async function StartOnboarding(Input: { IsAdult: boolean; HasAccepted: boolean } | null, Next: string) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		if (Input) await AcceptTerms(Actor, Input);
		const Following = await FollowIntent(Actor, SafeNext(Next));
		await Remember("place");
		revalidatePath("/onboarding");
		return { Next: Following };
	});
}

export async function SkipTo(Step: "communities" | "profile" | "interests") {
	return RunAction(async () => {
		await RequireViewer();
		await Remember(Step);
	});
}

export async function JoinNearby(CommunityId: string, Note = "", Home: { Flat?: string; Entrance?: string } = {}) {
	return RunAction(async () => {
		const Outcome = await JoinCommunity(await RequireViewer(), CommunityId, Note, Home);
		revalidatePath("/onboarding");
		return Outcome;
	});
}

export async function RedeemCode(Code: string) {
	return RunAction(async () => {
		const Outcome = await AcceptInvitation(await RequireViewer(), Code);
		revalidatePath("/onboarding");
		return Outcome;
	});
}

export async function SavePhoto(PhotoId: string | null) {
	return RunAction(async () => {
		await UpdateProfile(await RequireViewer(), { PhotoId });
		revalidatePath("/", "layout");
	});
}

export async function SaveProfile(Input: { Name: string; Bio: string }, Step?: "interests") {
	return RunAction(async () => {
		await UpdateProfile(await RequireViewer(), Input);
		if (Step) await Remember(Step);
		revalidatePath("/", "layout");
	});
}

export async function SaveInterests(Interests: string[]) {
	return RunAction(async () => {
		await UpdateProfile(await RequireViewer(), { Interests: Interests as "events"[] });
		revalidatePath("/settings", "layout");
	});
}

export async function CompleteOnboarding() {
	return RunAction(async () => {
		await FinishOnboarding(await RequireViewer());
		(await cookies()).delete({ name: "onboarding", path: "/onboarding" });
	});
}

export async function Relate(PersonId: string, Kind: "follow" | "mute" | "block", IsOn: boolean) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		await { follow: SetFollow, mute: SetMute, block: SetBlock }[Kind](Actor, PersonId, IsOn);
		revalidatePath(`/u/${PersonId}`);
		revalidatePath("/settings/blocked");
	});
}

export async function LoadMorePosts(PersonId: string, Before: string) {
	return RunAction(async () => ListMorePosts(await RequireViewer(), PersonId, new Date(Before)));
}

export async function SavePrivacy(Input: Parameters<typeof UpdatePrivacy>[1]) {
	return RunAction(async () => {
		await UpdatePrivacy(await RequireViewer(), Input);
		revalidatePath("/settings", "layout");
	});
}

export async function SavePassword(Input: { Password?: string; NewPassword: string }) {
	return RunAction(async () => {
		await ChangePassword(await RequireViewer(), { Password: Input.Password, SessionId: await CurrentSessionId() }, Input.NewPassword);
		revalidatePath("/settings/security");
	});
}

export async function RequestEmailChange(Input: { Password?: string; Email: string }) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		const NewEmail = await PrepareEmailChange(Actor, { Password: Input.Password, SessionId: await CurrentSessionId() }, Input.Email);
		await Auth.api.changeEmail({ body: { newEmail: NewEmail, callbackURL: "/settings/security?email=changed" }, headers: await headers() });
		return { Email: NewEmail };
	});
}

export async function SignOutDevice(SessionId: string | null) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		if (SessionId) await RevokeSession(Actor, SessionId);
		else await RevokeOtherSessions(Actor, await CurrentSessionId());
		revalidatePath("/settings/security");
	});
}

export async function Disconnect(ConnectionId: string, Password?: string) {
	return RunAction(async () => {
		await RemoveConnection(await RequireViewer(), ConnectionId, { Password, SessionId: await CurrentSessionId() });
		revalidatePath("/settings/security");
	});
}

export async function SendTicket(Input: { Email?: string; Topic: string; Body: string }) {
	return RunAction(async () => {
		const Outcome = await CreateTicket(await GetViewer(), Input, await ClientAddress());
		revalidatePath("/settings/support");
		return Outcome;
	});
}

export async function DeleteMyAccount(Password?: string) {
	return RunAction(async () => {
		const Actor = await RequireViewer();
		await DeleteAccount(Actor, { Password, SessionId: await CurrentSessionId() });
		const Jar = await cookies();
		for (const Item of Jar.getAll()) if (/better-auth|^community$/.test(Item.name)) Jar.delete(Item.name);
	});
}
