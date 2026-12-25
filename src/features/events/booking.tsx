"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { BookSlot, CancelBooking } from "@/app/(app)/facilities/actions";
import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Field, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

type Slot = { Key: string; StartsAt: string; Label: string; State: "free" | "past" | "mine" | "booked"; BookingId: string | null; Name: string | null };

export function CancelBookingButton(Props: { BookingId: string; Label: string; IsOther?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsAsking, SetIsAsking] = useState(false);
	const [Reason, SetReason] = useState("");
	const { Run: Send, IsWorking, Failure } = useAction();
	const Cancel = async () => {
		if (!(await Send(() => CancelBooking(Props.BookingId, Reason), { Success: T("Booking cancelled"), IsInline: true })).Ok) return;
		SetIsAsking(false);
		Router.refresh();
	};
	return (
		<>
			<Button Size="sm" Kind="ghost" aria-label={T("Cancel booking {time}", { time: Props.Label })} onClick={() => SetIsAsking(true)}>{T("Cancel")}</Button>
			{Props.IsOther ? (
				<Dialog Size="sm" IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Cancel this booking?")} Description={`${Props.Label}. ${T("The person who booked gets a notification with the date and your reason.")}`} Footer={<><Button onClick={() => SetIsAsking(false)}>{T("Keep booking")}</Button><Button Kind="danger" IsLoading={IsWorking} onClick={Cancel}>{T("Cancel booking")}</Button></>}>
					<Field Label={T("Reason")} IsOptional={T("optional")} Error={Failure?.Error}><Textarea rows={2} maxLength={300} value={Reason} onChange={(Event) => SetReason(Event.target.value)} /></Field>
				</Dialog>
			) : <ConfirmDialog IsOpen={IsAsking} OnClose={() => SetIsAsking(false)} Title={T("Cancel this booking?")} Description={`${Props.Label}. ${T("The time becomes free for your neighbors.")}`} ConfirmLabel={T("Cancel booking")} CancelLabel={T("Keep booking")} IsDangerous OnConfirm={async () => { if ((await Run(() => CancelBooking(Props.BookingId), { Success: T("Booking cancelled") })).Ok) Router.refresh(); }} />}
		</>
	);
}

export function DayGrid(Props: { FacilityId: string; Slots: Slot[]; CanBook: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking } = useAction();
	const [Pending, SetPending] = useState<string | null>(null);
	const Book = async (Item: Slot) => {
		if (Pending) return;
		SetPending(Item.Key);
		await Run(() => BookSlot(Props.FacilityId, Item.StartsAt), { Success: T("Booked for {time}", { time: Item.Label }) });
		SetPending(null);
		Router.refresh();
	};
	return (
		<ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
			{Props.Slots.map((Item) => (
				<li key={Item.Key} className={Cx("flex min-h-13 items-center gap-4 border-l-4 py-1.5 pr-2.5 pl-3.5", Item.State === "mine" ? "border-l-brand bg-brand-soft" : Item.State === "booked" ? "border-l-line-strong bg-sunken" : "border-l-transparent")}>
					<span className={Cx("w-36 shrink-0 text-sm tabular-nums", Item.State === "past" || Item.State === "booked" ? "text-muted" : "font-medium")}>{Item.Label}</span>
					<span className={Cx("min-w-0 flex-1 truncate text-sm", Item.State === "mine" ? "font-medium text-brand-ink" : "text-muted")}>{Item.State === "mine" ? T("Your booking") : Item.State === "booked" ? Item.Name ?? T("Booked") : Item.State === "past" ? T("Over") : T("Available")}</span>
					{Item.State === "free" && Props.CanBook && <Button Size="sm" IsLoading={Pending === Item.Key} disabled={IsWorking} aria-label={T("Book {time}", { time: Item.Label })} onClick={() => Book(Item)}>{T("Book")}</Button>}
					{Item.BookingId && <CancelBookingButton BookingId={Item.BookingId} Label={Item.Label} IsOther={Item.State === "booked"} />}
				</li>
			))}
		</ul>
	);
}

export function KeepInView(Props: { children: React.ReactNode; Day: string; Label: string }) {
	const Root = useRef<HTMLElement>(null);
	useEffect(() => {
		const Target = Root.current?.querySelector<HTMLElement>("[aria-current=date]");
		if (Root.current && Target) Root.current.scrollLeft = Target.offsetLeft - Root.current.clientWidth / 2 + Target.clientWidth / 2;
	}, [Props.Day]);
	return <nav ref={Root} aria-label={Props.Label} className="relative -mx-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:px-0">{Props.children}</nav>;
}
