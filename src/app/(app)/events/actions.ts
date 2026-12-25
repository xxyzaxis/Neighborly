"use server";

import { RunAction } from "@/server/action";
import * as Events from "@/server/services/events";
import { RequireViewer } from "@/server/session";

export async function CreateEvent(Input: Events.EventFields) {
	return RunAction(async () => Events.CreateEvent(await RequireViewer(), Input));
}

export async function UpdateEvent(Id: string, Input: Events.EventFields, Scope: Events.EventScope, Before?: Record<string, unknown>) {
	return RunAction(async () => Events.UpdateEvent(await RequireViewer(), Id, Input, Scope, Before));
}

export async function CancelEvent(Id: string, Scope: Events.EventScope) {
	return RunAction(async () => Events.CancelEvent(await RequireViewer(), Id, Scope));
}

export async function TakeOverEvent(Id: string) {
	return RunAction(async () => Events.TakeOverEvent(await RequireViewer(), Id));
}

export async function HighlightEvent(Id: string, IsOn: boolean) {
	return RunAction(async () => Events.HighlightEvent(await RequireViewer(), Id, IsOn));
}

export async function RespondToEvent(Id: string, Status: "going" | "maybe" | "declined") {
	return RunAction(async () => Events.RespondToEvent(await RequireViewer(), Id, Status));
}

export async function ListAttendees(Id: string, Status: Events.Rsvp, Offset: number) {
	return RunAction(async () => Events.ListAttendees(await RequireViewer(), Id, Status, Offset));
}

export async function SearchInvitees(Id: string, Query: string) {
	return RunAction(async () => Events.SearchInvitees(await RequireViewer(), Id, Query));
}

export async function InviteNeighbors(Id: string, UserIds: string[]) {
	return RunAction(async () => Events.InviteNeighbors(await RequireViewer(), Id, UserIds));
}

export async function CheckIn(Id: string, UserId: string, IsIn: boolean) {
	return RunAction(async () => Events.CheckIn(await RequireViewer(), Id, UserId, IsIn));
}

export async function MessageAttendees(Id: string, Input: { Text: string; IsEveryone: boolean }) {
	return RunAction(async () => Events.MessageAttendees(await RequireViewer(), Id, Input));
}

export async function RenewFeed() {
	return RunAction(async () => Events.RenewFeed(await RequireViewer()));
}

export async function RevokeFeed() {
	return RunAction(async () => Events.RevokeFeed(await RequireViewer()));
}
