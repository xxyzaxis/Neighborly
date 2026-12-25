import { Users } from "lucide-react";
import type { Metadata } from "next";

import { EventForm } from "@/features/events/event-form";
import { EventCategories } from "@/lib/catalog";
import { AddDays, Today } from "@/lib/zoned";
import { GetT } from "@/server/i18n";
import { GetScope } from "@/server/permissions";
import { ListEventHosts } from "@/server/services/events";
import { ListPostingLimits } from "@/server/services/posts";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Empty, PageHeader } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Plan an event") };
}

export default async function NewEventPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Viewer = await RequirePageViewer();
	const [T, Scope, Hosts, Limits, Query] = await Promise.all([GetT(), GetScope(Viewer.Id), ListEventHosts(Viewer), ListPostingLimits(Viewer), Props.searchParams]);
	const Text = (Name: string, Limit: number) => (typeof Query[Name] === "string" ? Query[Name].slice(0, Limit) : "");
	const Host = Hosts.find((Item) => Item.Id === (Text("community", 36) || Scope.Active?.Id)) ?? Hosts.find((Item) => Item.Id === Scope.Ids[0] && !Limits.has(Item.Id)) ?? Hosts.find((Item) => !Limits.has(Item.Id)) ?? Hosts[0];
	const Category = Text("category", 40) in EventCategories ? (Text("category", 40) as keyof typeof EventCategories) : "gathering";
	const Now = Today();
	const Wanted = /^\d{4}-\d\d-\d\d$/.test(Text("date", 10)) && Text("date", 10) >= Now ? Text("date", 10) : AddDays(Now, 7);
	return (
		<>
			<PageHeader Back={{ Href: "/events", Label: T("Events") }} Title={T("Plan an event")} className="mb-7" />
			{Host ? (
				<EventForm MinDate={Now} Hosts={Hosts} Limited={Scope.Communities.flatMap(({ Id, Name, Slug }) => (Limits.has(Id) ? [{ Id, Name, Slug, Limit: Limits.get(Id)! }] : []))} Initial={{ CommunityId: Host.Id, Title: Text("title", 120), Description: Text("description", 5000), Category, CoverId: null, Date: Wanted, StartTime: "17:00", EndTime: "19:00", EndDate: null, TimeZone: "Europe/Bratislava", Venue: Text("venue", 160), Lat: null, Lng: null, Capacity: null, AllowMaybe: true, ShowAttendees: true, Visibility: "community", Recurrence: "none", Occurrences: 6, IsOfficial: false, NeedsVolunteers: Category === "volunteering" }} />
			) : (
				<Empty Icon={<Users />} Title={T("Join a community first")} Text={T("Events belong to a community, so neighbors know who is inviting them.")} Action={<LinkButton Kind="primary" href="/communities">{T("Find or start a community")}</LinkButton>} />
			)}
		</>
	);
}
