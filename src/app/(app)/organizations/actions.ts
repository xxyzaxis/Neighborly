"use server";

import { revalidatePath } from "next/cache";

import type { OrganizationKind } from "@/lib/catalog";
import { RunAction } from "@/server/action";
import { AddColleague, CreateOrganization, DeleteOrganization, LinkCommunity, RemoveColleague, SearchColleagues, SetColleagueRole, UnlinkCommunity, UpdateOrganization } from "@/server/services/organizations";
import { RequireViewer } from "@/server/session";

type Details = { Name: string; Kind: OrganizationKind; Description: string };

export async function CreateOrganizationAction(Input: Details) {
	return RunAction(async () => CreateOrganization(await RequireViewer(), Input));
}

export async function UpdateOrganizationAction(Slug: string, Input: Details, Before?: Record<string, unknown>) {
	return RunAction(async () => {
		await UpdateOrganization(await RequireViewer(), Slug, Input, Before);
		revalidatePath(`/organizations/${Slug}`);
	});
}

export async function DeleteOrganizationAction(Slug: string) {
	return RunAction(async () => DeleteOrganization(await RequireViewer(), Slug));
}

export async function LinkCommunityAction(Slug: string, CommunityId: string) {
	return RunAction(async () => {
		await LinkCommunity(await RequireViewer(), Slug, CommunityId);
		revalidatePath(`/organizations/${Slug}`);
	});
}

export async function UnlinkCommunityAction(Slug: string, CommunityId: string) {
	return RunAction(async () => {
		await UnlinkCommunity(await RequireViewer(), Slug, CommunityId);
		revalidatePath(`/organizations/${Slug}`);
	});
}

export async function SearchColleaguesAction(Slug: string, Query: string) {
	return RunAction(async () => SearchColleagues(await RequireViewer(), Slug, Query));
}

export async function AddColleagueAction(Slug: string, UserId: string, Role: "member" | "admin") {
	return RunAction(async () => {
		await AddColleague(await RequireViewer(), Slug, UserId, Role);
		revalidatePath(`/organizations/${Slug}`);
	});
}

export async function SetColleagueRoleAction(Slug: string, UserId: string, Role: "member" | "admin" | "owner") {
	return RunAction(async () => {
		await SetColleagueRole(await RequireViewer(), Slug, UserId, Role);
		revalidatePath(`/organizations/${Slug}`);
	});
}

export async function RemoveColleagueAction(Slug: string, UserId: string) {
	return RunAction(async () => {
		await RemoveColleague(await RequireViewer(), Slug, UserId);
		revalidatePath(`/organizations/${Slug}`);
	});
}
