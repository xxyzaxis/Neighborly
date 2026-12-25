"use client";

import { Check, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CheckIn, ListAttendees, MessageAttendees } from "@/app/(app)/events/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, SkeletonRows } from "@/ui/display";
import { Choices, Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

type Status = "going" | "maybe" | "waitlist" | "declined";
type Person = { Id: string; Name: string; Image: string | null; IsIn: boolean };

export function CheckInList(Props: { EventId: string; CanCheckIn: boolean; Counts: { Going: number; Maybe: number; Waitlist: number } }) {
	const T = useT();
	const Router = useRouter();
	const { Run, Failure } = useAction();
	const [Tab, SetTab] = useState<Status>("going");
	const [Loaded, SetLoaded] = useState<{ People: Person[]; HasMore: boolean } | null>(null);
	const [Query, SetQuery] = useState("");
	const [Pending, SetPending] = useState<string | null>(null);
	const Load = async (Before: Person[]) => {
		const Outcome = await Run(() => ListAttendees(Props.EventId, Tab, Before.length), { IsInline: true });
		if (Outcome.Ok) SetLoaded({ People: [...Before, ...Outcome.Data.People], HasMore: Outcome.Data.HasMore });
	};
	useEffect(() => {
		SetLoaded(null);
		void Load([]);
	}, [Tab, Props.EventId]);
	const Mark = async (Person: Person) => {
		SetPending(Person.Id);
		const Outcome = await Run(() => CheckIn(Props.EventId, Person.Id, !Person.IsIn));
		SetPending(null);
		if (!Outcome.Ok) return;
		SetLoaded((Now) => Now && { ...Now, People: Now.People.map((Item) => (Item.Id === Person.Id ? { ...Item, IsIn: !Person.IsIn } : Item)) });
		Router.refresh();
	};
	const Plain = (Text: string) => Text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
	const Shown = Loaded?.People.filter((Person) => Plain(Person.Name).includes(Plain(Query.trim()))) ?? [];
	const Tabs: [Status, string, number | null][] = [["going", T("Going"), Props.Counts.Going], ["maybe", T("Maybe"), Props.Counts.Maybe], ["waitlist", T("Waitlist"), Props.Counts.Waitlist], ["declined", T("Can't go"), null]];
	return (
		<section aria-label={T("Attendees")}>
			<div role="group" aria-label={T("Answers")} className="flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:none]">
				{Tabs.map(([Value, Label, Total]) => <button key={Value} type="button" aria-pressed={Tab === Value} onClick={() => SetTab(Value)} className={Cx("-mb-px h-11 shrink-0 border-b-2 text-sm font-medium", Tab === Value ? "border-brand" : "border-transparent text-muted hover:text-ink")}>{Label}{Total !== null && <span className="ml-1.5 text-muted tabular-nums">{Total}</span>}</button>)}
			</div>
			<div className="relative mt-4">
				<Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
				<Input type="search" aria-label={T("Find a person")} placeholder={T("Find a person")} value={Query} onChange={(Event) => SetQuery(Event.target.value)} className="pl-9" />
			</div>
			{!Props.CanCheckIn && (Tab === "going" || Tab === "maybe") && <p className="mt-3 text-sm text-muted">{T("Check-in opens three hours before the start.")}</p>}
			{!Loaded && Failure ? <p role="alert" className="py-6 text-danger">{Failure.Error}</p> : !Loaded ? <SkeletonRows Count={4} /> : Shown.length === 0 ? <p className="py-8 text-center text-muted">{Query ? T("Nobody on this list matches that name.") : T("Nobody here yet.")}</p> : (
				<ul className="mt-2 divide-y divide-line">
					{Shown.map((Person) => (
						<li key={Person.Id} className="flex min-h-14 items-center gap-3 py-1.5">
							<Avatar Name={Person.Name} Image={Person.Image} Size="sm" />
							<span className="min-w-0 flex-1 truncate">{Person.Name}</span>
							{Props.CanCheckIn && (Tab === "going" || Tab === "maybe") && <Button Size="sm" Kind={Person.IsIn ? "ghost" : "secondary"} Icon={Person.IsIn ? <Check aria-hidden className="text-brand" /> : undefined} aria-pressed={Person.IsIn} aria-label={Person.IsIn ? T("Undo check-in for {name}", { name: Person.Name }) : T("Check in {name}", { name: Person.Name })} IsLoading={Pending === Person.Id} onClick={() => Mark(Person)}>{Person.IsIn ? T("Here") : T("Check in")}</Button>}
						</li>
					))}
				</ul>
			)}
			{Loaded?.HasMore && <Button className="mt-3" onClick={() => Load(Loaded.People)}>{T("Show more")}</Button>}
		</section>
	);
}

export function AttendeeMessage(Props: { EventId: string }) {
	const T = useT();
	const { Run, IsWorking, ErrorFor } = useAction();
	const [Text, SetText] = useState("");
	const [Audience, SetAudience] = useState<"going" | "all">("all");
	return (
		<form
			className="space-y-4"
			onSubmit={async (Event) => {
				Event.preventDefault();
				const Outcome = await Run(() => MessageAttendees(Props.EventId, { Text, IsEveryone: Audience === "all" }), { Success: T("Message sent") });
				if (Outcome.Ok) SetText("");
			}}
		>
			<div>
				<h2 className="text-lg">{T("Tell your attendees something")}</h2>
				<p className="mt-1 text-sm text-muted">{T("Arrives as a notification with your name. Good for last-minute details.")}</p>
			</div>
			<Choices Label={T("Who should get it")} Selected={[Audience]} OnChange={([Next]) => Next && SetAudience(Next)} Options={[{ Value: "all", Label: T("Everyone interested") }, { Value: "going", Label: T("Only those going") }]} />
			<Field Label={T("Message")} Error={ErrorFor("Text")} Hint={`${Text.length}/500`}>
				<Textarea value={Text} maxLength={500} onChange={(Event) => SetText(Event.target.value)} placeholder={T("We are meeting by the back gate because of the rain.")} />
			</Field>
			<Button type="submit" Kind="primary" IsLoading={IsWorking} disabled={Text.trim().length < 3}>{T("Send to attendees")}</Button>
		</form>
	);
}
