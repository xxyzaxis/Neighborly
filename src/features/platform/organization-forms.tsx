"use client";

import { Link2, Plus, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AddColleagueAction, CreateOrganizationAction, DeleteOrganizationAction, LinkCommunityAction, RemoveColleagueAction, SearchColleaguesAction, SetColleagueRoleAction, UnlinkCommunityAction, UpdateOrganizationAction } from "@/app/(app)/organizations/actions";
import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { OrganizationKinds, type OrganizationKind } from "@/lib/catalog";
import { Button } from "@/ui/button";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Avatar } from "@/ui/display";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { Menu } from "@/ui/menu";
import { useAction } from "@/ui/toast";

export function OrganizationForm(Props: { Slug?: string; Name?: string; Kind?: OrganizationKind; Description?: string; IsVerified?: boolean; OnDone?: () => void }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, ErrorFor } = useAction();
	const [Values, SetValues] = useState({ Name: Props.Name ?? "", Kind: Props.Kind ?? ("property_manager" as OrganizationKind), Description: Props.Description ?? "" });
	const Saved = useBase(Values);
	return (
		<form className="max-w-lg space-y-5" onSubmit={async (Event) => {
			Event.preventDefault();
			if (Props.Slug) {
				const Outcome = await Run(() => UpdateOrganizationAction(Props.Slug!, Values, Saved.Base), { Success: T("Saved") });
				Saved.Check(Outcome);
				if (Outcome.Ok) Props.OnDone?.();
				return;
			}
			const Outcome = await Run(() => CreateOrganizationAction(Values));
			if (Outcome.Ok) Router.push(`/organizations/${Outcome.Data.Slug}`);
		}}>
			<Field Label={T("Name of the organization")} Error={ErrorFor("Name")} Hint={Props.IsVerified ? T("If you change the name or the kind, the organization has to be verified again.") : undefined}><Input value={Values.Name} maxLength={80} required autoComplete="organization" onChange={(Event) => SetValues({ ...Values, Name: Event.target.value })} /></Field>
			<Field Label={T("Kind")} Error={ErrorFor("Kind")}><Select value={Values.Kind} onChange={(Event) => SetValues({ ...Values, Kind: Event.target.value as OrganizationKind })}>{Object.entries(OrganizationKinds).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}</Select></Field>
			<Field Label={T("What it looks after")} IsOptional={T("optional")} Error={ErrorFor("Description")}><Textarea value={Values.Description} maxLength={500} onChange={(Event) => SetValues({ ...Values, Description: Event.target.value })} /></Field>
			<ConflictNotice Current={Saved.Conflict} Mine={Values} OnKeep={Saved.Keep} Labels={{ Name: T("Name of the organization"), Kind: { Label: T("Kind"), Show: (Value) => T(OrganizationKinds[Value as OrganizationKind]) }, Description: T("What it looks after") }} />
			<Button Kind="primary" type="submit" IsLoading={IsWorking}>{Props.Slug ? T("Save") : T("Create organization")}</Button>
		</form>
	);
}

export function LinkCommunityButton(Props: { Slug: string; Options: { Id: string; Name: string }[] }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Chosen, SetChosen] = useState("");
	return (
		<>
			<Button Icon={<Link2 />} onClick={() => SetIsOpen(true)}>{T("Link a community")}</Button>
			<Dialog
				Size="sm"
				IsOpen={IsOpen}
				OnClose={() => SetIsOpen(false)}
				Title={T("Link a community")}
				Description={T("You can link communities you own. Residents and their roles stay as they are.")}
				Footer={Props.Options.length > 0 && <Button Kind="primary" IsLoading={IsWorking} disabled={!Chosen} onClick={async () => {
					const Outcome = await Run(() => LinkCommunityAction(Props.Slug, Chosen), { Success: T("Community linked") });
					if (Outcome.Ok) SetIsOpen(false);
				}}>{T("Link")}</Button>}
			>
				{Props.Options.length === 0 ? <p className="text-muted">{T("Every community you own is already linked, or you do not own one yet. The owner of another community can link it after you add them here as an administrator.")}</p> : (
					<Field Label={T("Community")}><Select value={Chosen} onChange={(Event) => SetChosen(Event.target.value)}><option value="">{T("Choose a community")}</option>{Props.Options.map((Item) => <option key={Item.Id} value={Item.Id}>{Item.Name}</option>)}</Select></Field>
				)}
			</Dialog>
		</>
	);
}

export function UnlinkButton(Props: { Slug: string; CommunityId: string; Name: string }) {
	const T = useT();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	return (
		<>
			<Button Kind="ghost" Size="sm" onClick={() => SetIsOpen(true)}>{T("Unlink")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Unlink {name}?", { name: Props.Name })} Description={T("The community keeps everything it has. It is no longer covered by the organization's plan.")} ConfirmLabel={T("Unlink")} IsDangerous OnConfirm={() => Run(() => UnlinkCommunityAction(Props.Slug, Props.CommunityId), { Success: T("Community unlinked") })} />
		</>
	);
}

export function AddColleagueButton(Props: { Slug: string; CanAddAdmins: boolean }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Query, SetQuery] = useState("");
	const [Role, SetRole] = useState<"member" | "admin">("member");
	const [Found, SetFound] = useState<{ Id: string; Name: string; Image: string | null }[] | null>(null);
	useEffect(() => {
		if (Query.trim().length < 2) {
			SetFound(null);
			return;
		}
		let IsCurrent = true;
		const Timer = setTimeout(async () => {
			const Outcome = await SearchColleaguesAction(Props.Slug, Query);
			if (IsCurrent && Outcome.Ok) SetFound(Outcome.Data);
		}, 250);
		return () => {
			IsCurrent = false;
			clearTimeout(Timer);
		};
	}, [Query, Props.Slug]);
	return (
		<>
			<Button Icon={<UserPlus />} onClick={() => SetIsOpen(true)}>{T("Add a person")}</Button>
			<Dialog Size="sm" IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Add a person")} Description={T("You can add people from communities you administer.")}>
				<div className="min-h-56 space-y-4">
					{Props.CanAddAdmins && <Field Label={T("Role")}><Select value={Role} onChange={(Event) => SetRole(Event.target.value as "member")}><option value="member">{T("Staff: sees the portal")}</option><option value="admin">{T("Administrator: manages people, links, and billing")}</option></Select></Field>}
					<Field Label={T("Name")}><Input type="search" value={Query} autoComplete="off" onChange={(Event) => SetQuery(Event.target.value)} /></Field>
					<ul aria-live="polite" className="divide-y divide-line">
						{Found?.map((Person) => (
							<li key={Person.Id} className="flex items-center gap-3 py-2">
								<Avatar Name={Person.Name} Image={Person.Image} Size="sm" />
								<span className="min-w-0 flex-1 truncate">{Person.Name}</span>
								<Button Size="sm" Icon={<Plus />} disabled={IsWorking} onClick={async () => {
									const Outcome = await Run(() => AddColleagueAction(Props.Slug, Person.Id, Role), { Success: T("{name} was added", { name: Person.Name }) });
									if (Outcome.Ok) SetIsOpen(false);
								}}>{T("Add")}</Button>
							</li>
						))}
						{Found?.length === 0 && <li className="py-3 text-muted">{T("Nobody with that name in your communities.")}</li>}
					</ul>
				</div>
			</Dialog>
		</>
	);
}

export function ColleagueMenu(Props: { Slug: string; Person: { Id: string; Name: string; Role: string }; IsSelf: boolean; IsOwner: boolean; CanRemove: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsRemoving, SetIsRemoving] = useState(false);
	const [Wanted, SetWanted] = useState<"member" | "admin" | "owner" | null>(null);
	const Set = (Role: "member" | "admin" | "owner") => {
		if (Role !== Props.Person.Role) SetWanted(Role);
	};
	const Explain = { member: T("They see the portal and its numbers, and lose access to people, links, and billing."), admin: T("They can manage people, links, and billing."), owner: T("They get the same rights as you, including deleting the organization. They can also remove you.") };
	if (!Props.IsOwner && !Props.CanRemove) return <span className="size-9" />;
	return (
		<>
			<Menu
				Label={T("Options for {name}", { name: Props.Person.Name })}
				Trigger={<span aria-hidden className="text-lg leading-none">⋯</span>}
				Items={[
					...(Props.IsOwner ? [{ Label: T("Owner"), IsChecked: Props.Person.Role === "owner", OnSelect: () => Set("owner") }, { Label: T("Administrator"), IsChecked: Props.Person.Role === "admin", OnSelect: () => Set("admin") }, { Label: T("Staff"), IsChecked: Props.Person.Role === "member", OnSelect: () => Set("member") }, "divider" as const] : []),
					{ Label: Props.IsSelf ? T("Leave the organization") : T("Remove"), IsDangerous: true, OnSelect: () => SetIsRemoving(true) },
				]}
			/>
			<ConfirmDialog IsOpen={Wanted !== null} OnClose={() => SetWanted(null)} Title={T("Change the role of {name}?", { name: Props.Person.Name })} Description={Props.IsSelf ? T("This is your own role. You may lose rights that only another owner can give back.") : Explain[Wanted ?? "member"]} ConfirmLabel={T("Change role")} OnConfirm={() => Run(() => SetColleagueRoleAction(Props.Slug, Props.Person.Id, Wanted!), { Success: T("Role changed") })} />
			<ConfirmDialog IsOpen={IsRemoving} OnClose={() => SetIsRemoving(false)} Title={Props.IsSelf ? T("Leave the organization?") : T("Remove {name}?", { name: Props.Person.Name })} Description={T("Roles in the communities themselves do not change.")} ConfirmLabel={Props.IsSelf ? T("Leave") : T("Remove")} IsDangerous OnConfirm={async () => {
				const Outcome = await Run(() => RemoveColleagueAction(Props.Slug, Props.Person.Id));
				if (Outcome.Ok && Props.IsSelf) Router.push("/organizations");
			}} />
		</>
	);
}

export function OrganizationSettings(Props: { Slug: string; Name: string; Kind: OrganizationKind; Description: string; IsVerified: boolean; IsOwner: boolean }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [IsDeleting, SetIsDeleting] = useState(false);
	return (
		<>
			<Button onClick={() => SetIsOpen(true)}>{T("Edit")}</Button>
			<Dialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Edit organization")}>
				<OrganizationForm {...Props} OnDone={() => SetIsOpen(false)} />
				{Props.IsOwner && <div className="mt-6 border-t border-line pt-4"><Button Kind="ghost" className="-ml-4 text-danger" onClick={() => SetIsDeleting(true)}>{T("Delete organization")}</Button></div>}
			</Dialog>
			<ConfirmDialog IsOpen={IsDeleting} OnClose={() => SetIsDeleting(false)} Title={T("Delete {name}?", { name: Props.Name })} Description={T("Linked communities are unlinked and keep everything they have. This cannot be undone.")} ConfirmLabel={T("Delete organization")} IsDangerous OnConfirm={async () => {
				const Outcome = await Run(() => DeleteOrganizationAction(Props.Slug));
				if (Outcome.Ok) Router.push("/organizations");
			}} />
		</>
	);
}
