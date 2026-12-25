import "server-only";

import { AppError } from "../errors";
import type { Viewer } from "../session";
import { JoinCommunity } from "./communities";
import { AcceptInvitation, PreviewInvitation } from "./invitations";
import { GetPublicCommunity } from "./places";

function Read(Next: string) {
	const Code = /^\/join\/([^/?#]+)/.exec(Next)?.[1];
	const Slug = /^\/c\/([a-z0-9-]+)\?join=1$/.exec(Next)?.[1];
	return { Code: Code ? decodeURIComponent(Code) : null, Slug: Slug ?? null };
}

async function OrNothing<Data>(Work: () => Promise<Data>) {
	try {
		return await Work();
	} catch (Caught) {
		if (Caught instanceof AppError || Caught instanceof URIError) return null;
		throw Caught;
	}
}

export async function ReadIntent(Reader: Viewer | null, Next: string, Client: string) {
	return OrNothing(async () => {
		const { Code, Slug } = Read(Next);
		if (Code) {
			const Found = await PreviewInvitation(Reader, Code, Client);
			return Found?.State === "active" && Found.Community ? { Name: Found.Community.Name, NeedsApproval: Found.NeedsApproval } : null;
		}
		const Community = Slug ? await GetPublicCommunity(Slug) : null;
		return Community ? { Name: Community.Name, NeedsApproval: false } : null;
	});
}

export async function FollowIntent(Actor: Viewer, Next: string) {
	const Joined = await OrNothing(async () => {
		const { Code, Slug } = Read(Next);
		if (Code) return AcceptInvitation(Actor, Code);
		const Community = Slug ? await GetPublicCommunity(Slug) : null;
		return Community ? JoinCommunity(Actor, Community.Id) : null;
	});
	return Joined ? `/c/${Joined.Slug}` : Next;
}
