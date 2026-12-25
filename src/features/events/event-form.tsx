"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { CreateEvent, UpdateEvent } from "@/app/(app)/events/actions";
import { MapView } from "@/features/discover/map-view";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { LimitNotice, type WriterCommunity } from "@/features/market/community-field";
import { useT } from "@/i18n/client";
import { EventCategories } from "@/lib/catalog";
import { AddDays, AddMonths, DaysBetween } from "@/lib/zoned";
import type { EventFields, EventHost, EventScope } from "@/server/services/events";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Checkbox, Choices, Field, Input, Select, Switch, Textarea } from "@/ui/form";
import { Locale } from "@/ui/time";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";
import { InCommunity } from "@/ui/shell/place";

function Section(Props: { Title: string; Text?: string; children: ReactNode }) {
	return (
		<section className="grid gap-x-10 gap-y-4 border-t border-line py-7 first:border-t-0 first:pt-0 lg:grid-cols-[200px_minmax(0,1fr)]">
			<div><h2 className="text-lg">{Props.Title}</h2>{Props.Text && <p className="mt-1 text-sm text-muted">{Props.Text}</p>}</div>
			<div className="min-w-0 space-y-5">{Props.children}</div>
		</section>
	);
}

export function EventForm(Props: { Hosts: EventHost[]; Initial: EventFields; EventId?: string; HasLaterDates?: boolean; MinDate: string; Limited?: WriterCommunity[] }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, ErrorFor, Failure } = useAction();
	const [Values, SetValues] = useState(Props.Initial);
	const Saved = useBase(Props.Initial);
	const [IsAsking, SetIsAsking] = useState(false);
	const [HasMap, SetHasMap] = useState(Props.Initial.Lat !== null);
	const [HasLimit, SetHasLimit] = useState(Props.Initial.Capacity !== null);
	const [HasZone, SetHasZone] = useState(Props.Initial.TimeZone !== "Europe/Bratislava");
	const [Zones, SetZones] = useState<string[]>([]);
	useEffect(() => SetZones(Intl.supportedValuesOf("timeZone")), []);
	const Change = (Changes: Partial<EventFields>) => SetValues((Now) => ({ ...Now, ...Changes }));
	const Host = Props.Hosts.find((Item) => Item.Id === Values.CommunityId) ?? Props.Hosts[0]!;
	const Limited = Props.EventId ? undefined : Props.Limited?.find((Item) => Item.Id === Values.CommunityId);
	const Submit = async (Scope: EventScope) => {
		const Input: EventFields = { ...Values, Capacity: HasLimit ? Values.Capacity ?? NaN : null, Lat: HasMap ? Values.Lat : null, Lng: HasMap ? Values.Lng : null, Visibility: Host.CanBePublic || Props.EventId ? Values.Visibility : "community", IsOfficial: (Host.IsStaff || Boolean(Props.EventId)) && Values.IsOfficial };
		const Outcome = Props.EventId ? await Run(() => UpdateEvent(Props.EventId!, Input, Scope, Saved.Base), { Success: T("Changes saved"), IsInline: true }) : await Run(() => CreateEvent(Input), { Success: T("Your event is live"), IsInline: true });
		SetIsAsking(false);
		Saved.Check(Outcome);
		if (!Outcome.Ok) {
			requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
			return;
		}
		Router.push(`/events/${Props.EventId ?? Outcome.Data.Id}`);
		Router.refresh();
	};
	const IsNextDay = !Values.EndDate && Values.EndTime !== "" && Values.StartTime !== "" && Values.EndTime < Values.StartTime;
	const Hours = IsNextDay ? Math.round(24 - (Number(Values.StartTime.slice(0, 2)) * 60 + Number(Values.StartTime.slice(3)) - Number(Values.EndTime.slice(0, 2)) * 60 - Number(Values.EndTime.slice(3))) / 60) : 0;
	const Last = Values.Date && Values.Recurrence !== "none" && Values.Occurrences >= 2 && Values.Occurrences <= 26 ? (Values.Recurrence === "monthly" ? AddMonths(Values.Date, Values.Occurrences - 1) : AddDays(Values.Date, (Values.Occurrences - 1) * (Values.Recurrence === "biweekly" ? 14 : 7))) : null;
	return (
		<form
			noValidate
			className="max-w-4xl"
			onSubmit={(Event) => {
				Event.preventDefault();
				if (Props.HasLaterDates) SetIsAsking(true);
				else void Submit("one");
			}}
		>
			<InCommunity Id={Values.CommunityId} OnChoose={Props.EventId ? undefined : (CommunityId) => { if (Props.Hosts.some((Item) => Item.Id === CommunityId)) Change({ CommunityId }); }} />
			<Section Title={T("What is it?")}>
				{Props.Hosts.length > 1 && !Props.EventId && (
					<Field Label={T("Community")} Error={ErrorFor("CommunityId")}>
						<Select value={Values.CommunityId} onChange={(Event) => Change({ CommunityId: Event.target.value })}>{Props.Hosts.map((Item) => <option key={Item.Id} value={Item.Id}>{Props.Limited?.some((Other) => Other.Id === Item.Id) ? T("{name} (you cannot post here now)", { name: Item.Name }) : Item.Name}</option>)}</Select>
					</Field>
				)}
				{Limited && <LimitNotice Community={Limited} />}
				<Field Label={T("Title")} Error={ErrorFor("Title")}><Input value={Values.Title} maxLength={120} onChange={(Event) => Change({ Title: Event.target.value })} placeholder={T("Courtyard grill and board games")} /></Field>
				<Field Label={T("Category")} Error={ErrorFor("Category")}>
					<Select value={Values.Category} onChange={(Event) => Change({ Category: Event.target.value as EventFields["Category"], ...(Event.target.value === "volunteering" ? { NeedsVolunteers: true } : {}) })}>{Object.entries(EventCategories).map(([Value, Label]) => <option key={Value} value={Value}>{T(Label)}</option>)}</Select>
				</Field>
				<Field Label={T("Description")} IsOptional={T("optional")} Error={ErrorFor("Description")}><Textarea rows={5} value={Values.Description} maxLength={5000} onChange={(Event) => Change({ Description: Event.target.value })} placeholder={T("What will happen, what to bring, who it is for")} /></Field>
				<ImagePicker Label={T("Cover photo")} Hint={T("A wide photo works best.")} Limit={1} Value={Values.CoverId ? [Values.CoverId] : []} OnChange={([Id]) => Change({ CoverId: Id ?? null })} />
			</Section>
			<Section Title={T("When")} Text={HasZone ? undefined : T("Times are in Bratislava time.")}>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
					<Field Label={T("Date")} Error={ErrorFor("Date")} className="col-span-2 sm:col-span-1"><Input type="date" min={Props.MinDate} value={Values.Date} onChange={(Event) => Change({ Date: Event.target.value, ...(Values.EndDate && Values.Date && Event.target.value ? { EndDate: AddDays(Values.EndDate, DaysBetween(Values.Date, Event.target.value)) } : {}) })} /></Field>
					<Field Label={T("Starts")} Error={ErrorFor("StartTime")}><Input type="time" value={Values.StartTime} onChange={(Event) => Change({ StartTime: Event.target.value })} /></Field>
					<Field Label={T("Ends")} Error={ErrorFor("EndTime")} Hint={IsNextDay ? T("The next day") : undefined}><Input type="time" value={Values.EndTime} onChange={(Event) => Change({ EndTime: Event.target.value })} /></Field>
				</div>
				{Hours > 12 && <p role="status" className="text-sm font-medium text-amber">{T("The event would end the next day and last about {n} hours. Check the end time.", { n: Hours })}</p>}
				<div className="flex flex-wrap gap-x-6 gap-y-1">
					<Checkbox Label={T("Ends on another day")} checked={Values.EndDate !== null} onChange={(Event) => Change({ EndDate: Event.target.checked && Values.Date ? AddDays(Values.Date, 1) : null })} disabled={!Values.Date} />
					{!HasZone && <Button Kind="ghost" Size="sm" className="-ml-3 sm:ml-0" onClick={() => SetHasZone(true)}>{T("Use another time zone")}</Button>}
				</div>
				{Values.EndDate !== null && <Field Label={T("Last day")} Error={ErrorFor("EndDate")}><Input type="date" min={Values.Date} value={Values.EndDate} onChange={(Event) => Change({ EndDate: Event.target.value || Values.Date })} className="sm:max-w-60" /></Field>}
				{HasZone && (
					<Field Label={T("Time zone")} Error={ErrorFor("TimeZone")}>
						<Select value={Values.TimeZone} onChange={(Event) => Change({ TimeZone: Event.target.value })}>
							{[...new Set(["Europe/Bratislava", Values.TimeZone, ...Zones])].map((Zone) => <option key={Zone} value={Zone}>{Zone.replaceAll("_", " ")}</option>)}
						</Select>
					</Field>
				)}
				{!Props.EventId && (
					<div className="grid gap-3 sm:grid-cols-2">
						<Field Label={T("Repeats")}>
							<Select value={Values.Recurrence} onChange={(Event) => Change({ Recurrence: Event.target.value as EventFields["Recurrence"] })}>
								<option value="none">{T("Does not repeat")}</option>
								<option value="weekly">{T("Every week")}</option>
								<option value="biweekly">{T("Every two weeks")}</option>
								<option value="monthly">{T("Every month")}</option>
							</Select>
						</Field>
						{Values.Recurrence !== "none" && <Field Label={T("Number of dates")} Error={ErrorFor("Occurrences")} Hint={Last ? T("Up to 26. The last one is {date}.", { date: new Intl.DateTimeFormat(Locale(T.Language), { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${Last}T12:00:00Z`)) }) : T("Up to 26.")}><Input type="number" inputMode="numeric" min={2} max={26} value={Number.isNaN(Values.Occurrences) ? "" : Values.Occurrences} onChange={(Event) => Change({ Occurrences: Event.target.valueAsNumber })} /></Field>}
					</div>
				)}
			</Section>
			<Section Title={T("Where")}>
				<Field Label={T("Place")} Error={ErrorFor("Venue")} Hint={T("A meeting point neighbors know. Avoid a private address in a public event.")}><Input value={Values.Venue} maxLength={160} onChange={(Event) => Change({ Venue: Event.target.value })} placeholder={T("Courtyard, by the big linden tree")} /></Field>
				<Switch Label={T("Show a spot on the map")} Hint={T("Saved to about 100 meters, never exact.")} Checked={HasMap} OnChange={SetHasMap} />
				{HasMap && (
					<div>
						<MapView Points={[]} Center={{ Lat: Values.Lat ?? Host.Lat ?? 48.148, Lng: Values.Lng ?? Host.Lng ?? 17.107, Zoom: 14 }} Picked={Values.Lat !== null && Values.Lng !== null ? { Lat: Values.Lat, Lng: Values.Lng } : null} OnPick={(Point) => Change({ Lat: Math.round(Point.Lat * 1000) / 1000, Lng: Math.round(Point.Lng * 1000) / 1000 })} className="h-72 overflow-hidden rounded-lg border border-line" />
						<p className="mt-2 text-sm text-muted">{Values.Lat === null ? T("Tap the map to choose a spot.") : T("Tap somewhere else to move the spot.")}</p>
					</div>
				)}
			</Section>
			<Section Title={T("Who is coming")}>
				<div className="divide-y divide-line">
					<div className="pb-3">
						<Switch Label={T("Limit the number of places")} Hint={T("You count too. When it is full, others join a waitlist and move up automatically.")} Checked={HasLimit} OnChange={(IsOn) => { SetHasLimit(IsOn); if (IsOn && Values.Capacity === null) Change({ Capacity: 20 }); }} />
						{HasLimit && <Field Label={T("Places")} Error={ErrorFor("Capacity")} className="mt-1 max-w-40"><Input type="number" inputMode="numeric" min={1} value={Values.Capacity === null || Number.isNaN(Values.Capacity) ? "" : Values.Capacity} onChange={(Event) => Change({ Capacity: Event.target.valueAsNumber })} /></Field>}
					</div>
					<div className="py-2"><Switch Label={T("Allow maybe")} Hint={T("Turn off if you need a firm count.")} Checked={Values.AllowMaybe} OnChange={(IsOn) => Change({ AllowMaybe: IsOn })} /></div>
					<div className="py-2"><Switch Label={T("Members can see who is coming")} Hint={T("If off, only you and community staff see names.")} Checked={Values.ShowAttendees} OnChange={(IsOn) => Change({ ShowAttendees: IsOn })} /></div>
					<div className="py-2"><Switch Label={T("Ask for volunteers")} Hint={T("The event is marked so people who like to help can find it.")} Checked={Values.NeedsVolunteers} OnChange={(IsOn) => Change({ NeedsVolunteers: IsOn })} /></div>
					{(Host.IsStaff || Values.IsOfficial) && <div className="py-2"><Switch Label={T("Official event")} Hint={T("Shown as organized by {community}.", { community: Host.Name })} Checked={Values.IsOfficial} OnChange={(IsOn) => Change({ IsOfficial: IsOn })} /></div>}
				</div>
				<div>
					<p className="mb-2 text-sm font-medium">{T("Who can see it")}</p>
					<Choices Label={T("Who can see it")} Selected={[Host.CanBePublic || Values.Visibility === "public" ? Values.Visibility : "community"]} OnChange={([Next]) => Next && Change({ Visibility: Next })} Options={[{ Value: "community" as const, Label: T("Members only") }, ...(Host.CanBePublic || Props.Initial.Visibility === "public" ? [{ Value: "public" as const, Label: T("Anyone with the link") }] : [])]} />
					<p className="mt-2 text-sm text-muted">{Values.Visibility === "public" && (Host.CanBePublic || Props.EventId) ? T("The public page shows the time, place, and description, but never names of people.") : Host.CanBePublic ? T("Only members of {community} can open it.", { community: Host.Name }) : T("This community is private, so only its staff can publish events outside it.")}</p>
				</div>
			</Section>
			<div className="mb-4"><ConflictNotice Current={Saved.Conflict} Mine={{ ...Values, Capacity: HasLimit ? Values.Capacity : null }} OnKeep={Saved.Keep} Labels={{ Title: T("Title"), Description: T("Description"), Category: { Label: T("Category"), Show: (Value) => T(EventCategories[Value as keyof typeof EventCategories]) }, Date: T("Date"), StartTime: T("Starts"), EndTime: T("Ends"), EndDate: T("Last day"), Venue: T("Place"), Lat: { Label: T("Place on the map") }, Capacity: T("Places"), CoverId: { Label: T("Cover photo") }, AllowMaybe: { Label: T("Allow maybe") }, ShowAttendees: { Label: T("Members can see who is coming") }, NeedsVolunteers: { Label: T("Ask for volunteers") }, IsOfficial: { Label: T("Official event") }, Visibility: { Label: T("Who can see it") } }} /></div>
			{Failure && !Saved.Conflict && <p role="alert" className="mb-4 text-danger">{Failure.Error}</p>}
			<div className="flex flex-wrap gap-2 border-t border-line pt-5">
				<Button type="submit" Kind="primary" Size="lg" disabled={Boolean(Limited)} IsLoading={IsWorking} className="max-sm:w-full">{Props.EventId ? T("Save changes") : T("Publish event")}</Button>
				<Button Size="lg" Kind="ghost" onClick={() => Router.back()} className="max-sm:w-full">{T("Cancel")}</Button>
			</div>
			<Dialog Size="sm" IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("This event repeats")}>
				<p className="text-muted">{T("Which dates should change? People who answered are told if the time or place is different.")}</p>
				<div className="mt-4 flex flex-col gap-2">
					<Button Kind="primary" IsLoading={IsWorking} onClick={() => Submit("one")}>{T("Only this date")}</Button>
					<Button IsLoading={IsWorking} onClick={() => Submit("following")}>{T("This and all later dates")}</Button>
				</div>
			</Dialog>
		</form>
	);
}
