"use client";

import { BadgeCheck, Ban, Clock, DoorOpen, History, House, MoreHorizontal, ShieldCheck, TriangleAlert, UserMinus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { SanctionPerson, LiftPersonSanction } from "@/features/moderation/actions";
import { DecisionDialog } from "@/features/moderation/decision-dialog";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { Roles } from "@/lib/catalog";
import type { ManagedMember } from "@/server/services/members";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Avatar, Badge, SkeletonRows } from "@/ui/display";
import { Menu, type MenuItem } from "@/ui/menu";
import { FormatDate } from "@/ui/time";
import { useAction } from "@/ui/toast";

import { ChangeRole, MovedOut, ReadHistory, SaveHome, Verify } from "./actions";
import { DescribeEntry } from "./audit";
import { HomeFields } from "./home-fields";
import { HomeLabel, VerifiedLabel } from "./labels";

type Role = "member" | "moderator" | "admin" | "owner";
const Rank = { member: 0, moderator: 1, admin: 2, owner: 3 };

export function MemberRows(Props: { CommunityId: string; Rows: ManagedMember[]; MyId: string; MyRole: Role; Rules: string[] }) {
	return <ul className="divide-y divide-line border-b border-line">{Props.Rows.map((Row) => <MemberRow key={Row.Id} {...Props} Row={Row} />)}</ul>;
}

function MemberRow(Props: Parameters<typeof MemberRows>[0] & { Row: ManagedMember }) {
	const T = useT();
	const { Row, CommunityId } = Props;
	const { Run, IsWorking } = useAction();
	const [Open, SetOpen] = useState<"warn" | "restrict" | "ban" | "remove_member" | "history" | "home" | "moved" | null>(null);
	const [NewRole, SetNewRole] = useState<Role | null>(null);
	const Penalty = Open === "history" || Open === "home" || Open === "moved" ? null : Open;
	const IsMe = Row.Id === Props.MyId;
	const CanAct = !IsMe && (Row.Role === "member" || Rank[Row.Role] < Rank[Props.MyRole]);
	const IsAdmin = Rank[Props.MyRole] >= 2;
	const Choices = (["member", "moderator", ...(Props.MyRole === "owner" ? (["admin", "owner"] as const) : [])] as Role[]).filter((Item) => Item !== Row.Role);
	const Explain: Record<Role, string> = {
		member: T("{name} becomes a regular member again and loses access to administration.", { name: Row.Name }),
		moderator: T("{name} will be able to approve members, handle reports, publish announcements, and restrict or ban residents.", { name: Row.Name }),
		admin: T("{name} will be able to change settings, manage moderators, see analytics, and download exports.", { name: Row.Name }),
		owner: T("{name} will have the same rights as you, including billing and closing the community. You cannot take this back on your own.", { name: Row.Name }),
	};
	const Items: MenuItem[] = [
		{ Label: T("History"), Icon: <History />, OnSelect: () => SetOpen("history") },
		...(Row.Status !== "banned" && (CanAct || IsMe) ? [{ Label: T("Flat and entrance"), Icon: <House />, OnSelect: () => SetOpen("home") }] : []),
		...(Row.Status === "active" && CanAct ? [{ Label: Row.VerifiedAt ? T("Remove verification") : T("Mark as verified"), Icon: <BadgeCheck />, OnSelect: () => void Run(() => Verify(CommunityId, Row.Id, !Row.VerifiedAt), { Success: Row.VerifiedAt ? T("Verification removed.") : T("{name} is verified.", { name: Row.Name }) }) }] : []),
		...(Row.Status === "active" && CanAct && IsAdmin ? (["divider", ...Choices.map((Item): MenuItem => ({ Label: T("Make {role}", { role: T(Roles[Item]).toLowerCase() }), Icon: <ShieldCheck />, OnSelect: () => SetNewRole(Item) }))] as MenuItem[]) : []),
		...(Row.Status === "active" && CanAct
			? ([
					"divider",
					{ Label: T("Warn"), Icon: <TriangleAlert />, OnSelect: () => SetOpen("warn") },
					Row.RestrictedUntil ? { Label: T("Allow posting again"), Icon: <Clock />, OnSelect: () => void Run(() => LiftPersonSanction(CommunityId, Row.Id, "restrict"), { Success: T("{name} can post again.", { name: Row.Name }) }) } : { Label: T("Stop from posting"), Icon: <Clock />, OnSelect: () => SetOpen("restrict") },
					...(IsAdmin ? [{ Label: T("Moved out"), Icon: <DoorOpen />, OnSelect: () => SetOpen("moved") }, { Label: T("Remove from the community"), Icon: <UserMinus />, IsDangerous: true, OnSelect: () => SetOpen("remove_member") }] : []),
					{ Label: T("Ban"), Icon: <Ban />, IsDangerous: true, OnSelect: () => SetOpen("ban") },
				] as MenuItem[])
			: []),
	];
	return (
		<li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5 sm:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_auto]">
			<div className="flex min-w-0 items-center gap-3">
				<Avatar Name={Row.Name} Image={Row.Image} Size="sm" />
				<div className="min-w-0">
					<p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link href={`/u/${Row.Id}`} className="font-medium wrap-anywhere hover:underline">{Row.Name}</Link>{IsMe && <span className="text-sm text-muted">{T("you")}</span>}{Row.Role !== "member" && <Badge Tone={Row.Role === "owner" ? "brand" : "neutral"}>{T(Roles[Row.Role])}</Badge>}{Row.RestrictedUntil && <Badge Tone="amber">{T("Cannot post until {date}", { date: FormatDate(Row.RestrictedUntil, T.Language, { day: "numeric", month: "short" }) })}</Badge>}{Row.IsSuspended && <Badge Tone="danger">{T("Account suspended")}</Badge>}</p>
					{(Row.Flat || Row.Entrance) && <p className="text-sm">{HomeLabel(T, Row)}</p>}
					<p className="text-sm text-muted sm:hidden">{T("Joined {date}", { date: FormatDate(Row.JoinedAt, T.Language) })}</p>
				</div>
			</div>
			<p className="hidden min-w-0 text-sm text-muted sm:block">
				<span className="block">{T("Joined {date}", { date: FormatDate(Row.JoinedAt, T.Language) })}{Row.CameWith ? `, ${T("with the code {name}", { name: Row.CameWith })}` : Row.InvitedBy && `, ${T("invited by {name}", { name: Row.InvitedBy })}`}</span>
				<span className="block">{Row.VerifiedAt ? VerifiedLabel(T, Row.VerifiedMethod) : T("Not verified")}</span>
			</p>
			{Row.Status === "banned" ? (
				<div className="flex items-center gap-1"><Button Size="sm" Kind="ghost" onClick={() => SetOpen("history")}>{T("History")}</Button>{IsAdmin && <Button Size="sm" IsLoading={IsWorking} onClick={() => Run(() => LiftPersonSanction(CommunityId, Row.Id, "ban"), { Success: T("Ban lifted. {name} can join again.", { name: Row.Name }) })}>{T("Lift ban")}</Button>}</div>
			) : <Menu Label={T("Actions for {name}", { name: Row.Name })} Trigger={<MoreHorizontal />} Items={Items} Width="w-64" />}
			{Open === "history" && <HistoryDialog CommunityId={CommunityId} UserId={Row.Id} Name={Row.Name} OnClose={() => SetOpen(null)} />}
			{Open === "home" && <HomeDialog CommunityId={CommunityId} Person={Row} OnClose={() => SetOpen(null)} />}
			<ConfirmDialog IsOpen={Open === "moved"} OnClose={() => SetOpen(null)} Title={T("{name} moved out?", { name: Row.Name })} Description={T("The membership ends without a penalty, and {name} gets a friendly message. Listings, requests, and bookings end. Events they planned stay, and administrators are asked to take them over. Old codes no longer let them in, but they can ask to come back.", { name: Row.Name })} ConfirmLabel={T("End membership")} OnConfirm={() => Run(() => MovedOut(CommunityId, Row.Id), { Success: T("The membership of {name} has ended.", { name: Row.Name }) })} />
			<DecisionDialog IsOpen={Penalty !== null} OnClose={() => SetOpen(null)} Title={Row.Name} Kinds={[Penalty ?? "warn"]} Rules={Props.Rules} OnDecide={({ Kind, Reason, Days }) => SanctionPerson(CommunityId, Row.Id, { Kind, Reason, Days })} />
			<ConfirmDialog IsOpen={NewRole !== null} OnClose={() => SetNewRole(null)} Title={NewRole ? T("Make {name} {role}?", { name: Row.Name, role: T(Roles[NewRole]).toLowerCase() }) : ""} Description={NewRole ? Explain[NewRole] : ""} ConfirmLabel={T("Change role")} OnConfirm={() => Run(() => ChangeRole(CommunityId, Row.Id, NewRole!), { Success: T("Role changed.") })} />
		</li>
	);
}

function HomeDialog(Props: { CommunityId: string; Person: ManagedMember; OnClose: () => void }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const [Home, SetHome] = useState({ Flat: Props.Person.Flat, Entrance: Props.Person.Entrance });
	const Saved = useBase(Home);
	return (
		<Dialog Size="sm" IsOpen OnClose={Props.OnClose} Title={T("Flat and entrance")} Description={Props.Person.Name} Footer={<><Button onClick={Props.OnClose}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={async () => {
			const Outcome = await Run(() => SaveHome(Props.CommunityId, Props.Person.Id, Home, Saved.Base), { IsInline: true, Success: T("Saved.") });
			Saved.Check(Outcome);
			if (Outcome.Ok) Props.OnClose();
		}}>{T("Save")}</Button></>}>
			<HomeFields Value={Home} OnChange={SetHome} />
			<div className="mt-3"><ConflictNotice Current={Saved.Conflict} Mine={Home} OnKeep={Saved.Keep} OnTake={() => { SetHome(Saved.Conflict as typeof Home); Saved.Keep(); }} Labels={{ Flat: T("Flat"), Entrance: T("Entrance") }} /></div>
			{Failure && !Saved.Conflict && <p role="alert" className="mt-3 text-sm text-danger">{Failure.Error}</p>}
		</Dialog>
	);
}

function HistoryDialog(Props: { CommunityId: string; UserId: string; Name: string; OnClose: () => void }) {
	const T = useT();
	const [Data, SetData] = useState<Extract<Awaited<ReturnType<typeof ReadHistory>>, { Ok: true }>["Data"] | null>(null);
	const [Failure, SetFailure] = useState<string | null>(null);
	useEffect(() => {
		let IsStale = false;
		ReadHistory(Props.CommunityId, Props.UserId).then(
			(Outcome) => {
				if (IsStale) return;
				if (Outcome.Ok) SetData(Outcome.Data);
				else SetFailure(Outcome.Error);
			},
			() => !IsStale && SetFailure(T("Could not reach Neighborly. Check your connection and try again.")),
		);
		return () => {
			IsStale = true;
		};
	}, [Props.CommunityId, Props.UserId, T]);
	return (
		<Dialog IsOpen OnClose={Props.OnClose} Title={T("History of {name}", { name: Props.Name })}>
			{Failure ? <p role="alert" className="text-danger">{Failure}</p> : !Data ? <SkeletonRows Count={3} /> : Data.IsHidden ? <p className="text-muted">{T("Only people with a higher role can see the history of someone on the team.")}</p> : (
				<>
					<p className="text-sm text-muted">{[Data.Person.VerifiedAt ? VerifiedLabel(T, Data.Person.VerifiedMethod) : T("Not verified"), T.Count(Data.Posts, "{n} post", "{n} posts"), T.Count(Data.Comments, "{n} comment", "{n} comments")].join(" · ")}</p>
					<ul className="mt-3 divide-y divide-line border-t border-line">
						{Data.Entries.map((Entry) => <li key={Entry.Id} className="py-3"><p className="font-medium">{DescribeEntry(T, { ...Entry, Person: Props.Name })}{Entry.IsReversed && <span className="font-normal text-muted"> ({T("reversed")})</span>}</p>{Entry.Reason && <p className="mt-0.5 text-sm whitespace-pre-line">{Entry.Reason}</p>}<p className="mt-0.5 text-sm text-muted">{FormatDate(Entry.CreatedAt, T.Language, { dateStyle: "medium", timeStyle: "short" })}{Entry.By && ` · ${Entry.By}`}{Entry.ExpiresAt && ` · ${T("until {date}", { date: FormatDate(Entry.ExpiresAt, T.Language) })}`}</p></li>)}
						<li className="py-3"><p className="font-medium">{T("Joined")}</p><p className="text-sm text-muted">{FormatDate(Data.Person.JoinedAt, T.Language)}</p></li>
					</ul>
				</>
			)}
		</Dialog>
	);
}
