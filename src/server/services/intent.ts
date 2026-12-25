import "server-only";

import { AppError } from "../errors";
import type { Viewer } from "../session";
import { JoinCommunity } from "./communities";
import { GetPublicEvent } from "./events";
import { AcceptInvitation, PreviewInvitation } from "./invitations";
import { GetPublicCommunity } from "./places";

function ReadEvent(Next: string) {
	return /^\/e\/([0-9a-f-]{36})\?join=1$/.exec(Next)?.[1] ?? null;
}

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
		const EventId = ReadEvent(Next);
		const Event = EventId ? await GetPublicEvent(EventId) : null;
		if (Event) return Event.CommunityPrivacy === "invite" ? null : { Name: Event.CommunityName, NeedsApproval: Event.CommunityPrivacy === "private" };
		if (Code) {
			const Found = await PreviewInvitation(Reader, Code, Client);
			return Found?.State === "active" && Found.Community ? { Name: Found.Community.Name, NeedsApproval: Found.NeedsApproval } : null;
		}
		const Community = Slug ? await GetPublicCommunity(Slug) : null;
		return Community ? { Name: Community.Name, NeedsApproval: false } : null;
	});
}

export async function FollowIntent(Actor: Viewer, Next: string) {
	const EventId = ReadEvent(Next);
	if (EventId) {
		const Seat = await OrNothing(async () => {
			const Event = await GetPublicEvent(EventId);
			return Event ? JoinCommunity(Actor, Event.CommunityId) : null;
		});
		return Seat?.Status === "active" ? `/events/${EventId}` : `/e/${EventId}`;
	}
	const Joined = await OrNothing(async () => {
		const { Code, Slug } = Read(Next);
		if (Code) return AcceptInvitation(Actor, Code);
		const Community = Slug ? await GetPublicCommunity(Slug) : null;
		return Community ? JoinCommunity(Actor, Community.Id) : null;
	});
	return Joined ? `/c/${Joined.Slug}` : Next;
}
