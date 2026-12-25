"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { PlacePicker } from "@/features/account/place-picker";
import { ConflictNotice, useBase, type FieldLabels } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { Interests, Roles } from "@/lib/catalog";
import type { GetSettings } from "@/server/services/communities";
import { Button, IconButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { ConfirmDialog, Dialog } from "@/ui/dialog";
import { Avatar } from "@/ui/display";
import { Field, Input, MoveRadio, Select, Switch, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { Close, EndOrganizationLink, HandOverTo, SaveSettings, SearchMembers } from "./actions";
import type { Privacy } from "./labels";

type Settings = Awaited<ReturnType<typeof GetSettings>>;
type Patch = Parameters<typeof SaveSettings>[1];

function Section(Props: { Id: string; Title: string; Text?: string; children: ReactNode; Save?: { Values: Patch; IsDirty: boolean; CommunityId: string; Start: Record<string, unknown>; Labels: FieldLabels }; Problems?: (Failure: { Error: string; Field?: string } | null) => void }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Saved = useBase(Props.Save?.Start ?? {});
	const Send = async (Save: NonNullable<typeof Props.Save>) => {
		const Outcome = await Run(() => SaveSettings(Save.CommunityId, Save.Values, Saved.Base), { IsInline: true, Success: T("Saved.") });
		Saved.Check(Outcome, Outcome.Ok ? Outcome.Data : undefined);
	};
	return (
		<section id={Props.Id} aria-labelledby={`${Props.Id}-title`} className="grid scroll-mt-20 gap-x-10 gap-y-4 border-t border-line py-7 first:border-0 first:pt-0 xl:grid-cols-[13rem_minmax(0,1fr)]">
			<div><h2 id={`${Props.Id}-title`} className="text-base">{Props.Title}</h2>{Props.Text && <p className="mt-1 text-sm text-muted">{Props.Text}</p>}</div>
			<form noValidate className="max-w-[560px] min-w-0 space-y-5" onSubmit={(Event) => { Event.preventDefault(); if (Props.Save) void Send(Props.Save); }}>
				{Props.children}
				{Props.Save && <ConflictNotice Current={Saved.Conflict} Mine={Props.Save.Values} OnKeep={Saved.Keep} Labels={Props.Save.Labels} />}
				{Failure && !Saved.Conflict && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				{Props.Save && <Button type="submit" IsLoading={IsWorking} disabled={!Props.Save.IsDirty}>{T("Save")}</Button>}
			</form>
		</section>
	);
}

export function CommunitySettings(Props: { Settings: Settings }) {
	const T = useT();
	const Start = Props.Settings;
	const [Basics, SetBasics] = useState({ Name: Start.Name, Description: Start.Description, Topic: Start.Topic, Place: Start.Place, LogoId: Start.LogoId });
	const [Texts, SetTexts] = useState({ Rules: Start.Rules, WelcomeMessage: Start.WelcomeMessage });
	const [Access, SetAccess] = useState({ Privacy: Start.Privacy as Privacy, RequiresVerification: Start.RequiresVerification, Domains: Start.Domains.join(", ") });
	const [Look, SetLook] = useState({ Accent: Start.Accent as "green", CoverId: Start.CoverId, Shortcuts: Start.Shortcuts });
	const IsDirty = (Now: object, Before: object) => JSON.stringify(Now) !== JSON.stringify(Before);
	const Accents = [{ Key: "green", Label: T("Green") }, { Key: "clay", Label: T("Clay") }, { Key: "sky", Label: T("Blue") }, { Key: "plum", Label: T("Plum") }] as const;
	const Move = (From: number, To: number) => {
		const Next = [...Look.Shortcuts];
		Next.splice(To, 0, Next.splice(From, 1)[0]!);
		SetLook({ ...Look, Shortcuts: Next });
	};
	return (
		<div>
			<Section Id="basics" Title={T("Name and description")} Save={{ CommunityId: Start.Id, Values: { Name: Basics.Name, Description: Basics.Description, Topic: Basics.Topic as "", PlaceId: Basics.Place?.Id ?? null, LogoId: Basics.LogoId }, Start: { Name: Start.Name, Description: Start.Description, Topic: Start.Topic, PlaceId: Start.Place?.Id ?? null, LogoId: Start.LogoId }, Labels: { Name: T("Name"), Description: T("Short description"), Topic: { Label: T("Topic") }, PlaceId: { Label: T("Place") }, LogoId: { Label: T("Logo") } }, IsDirty: IsDirty(Basics, { Name: Start.Name, Description: Start.Description, Topic: Start.Topic, Place: Start.Place, LogoId: Start.LogoId }) }}>
				<Field Label={T("Name")} Hint={Start.IsOfficial ? T("This community is marked as official. Contact support to change its name.") : undefined}><Input value={Basics.Name} maxLength={60} disabled={Start.IsOfficial} onChange={(Event) => SetBasics({ ...Basics, Name: Event.target.value })} /></Field>
				<Field Label={T("Short description")} Hint={T("Everyone can see this, so leave out addresses and phone numbers.")}><Textarea value={Basics.Description} maxLength={600} onChange={(Event) => SetBasics({ ...Basics, Description: Event.target.value })} /></Field>
				<PlacePicker Label={T("Place")} Hint={T("We show only the town or district, never an address.")} Value={Basics.Place} OnChange={(Place) => SetBasics({ ...Basics, Place })} />
				{Start.Kind === "group" && <Field Label={T("Topic")}><Select value={Basics.Topic} onChange={(Event) => SetBasics({ ...Basics, Topic: Event.target.value })}><option value="">{T("No topic")}</option>{Object.entries(Interests).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}</Select></Field>}
				<ImagePicker Label={T("Logo")} Limit={1} Value={Basics.LogoId ? [Basics.LogoId] : []} OnChange={(Next) => SetBasics({ ...Basics, LogoId: Next[0] ?? null })} />
			</Section>
			<Section Id="rules" Title={T("Rules and welcome")} Text={T("New members see the welcome message, and moderators quote the rules in their decisions.")} Save={{ CommunityId: Start.Id, Values: Texts, Start: { Rules: Start.Rules, WelcomeMessage: Start.WelcomeMessage }, Labels: { Rules: T("Rules"), WelcomeMessage: T("Welcome message") }, IsDirty: IsDirty(Texts, { Rules: Start.Rules, WelcomeMessage: Start.WelcomeMessage }) }}>
				<Field Label={T("Rules")} Hint={T("One rule per line.")}><Textarea value={Texts.Rules} maxLength={4000} className="min-h-36" onChange={(Event) => SetTexts({ ...Texts, Rules: Event.target.value })} /></Field>
				<Field Label={T("Welcome message")}><Textarea value={Texts.WelcomeMessage} maxLength={1200} onChange={(Event) => SetTexts({ ...Texts, WelcomeMessage: Event.target.value })} /></Field>
			</Section>
			<Section Id="access" Title={T("Who can join and post")} Save={{ CommunityId: Start.Id, Values: { ...(Start.IsOwner ? { Privacy: Access.Privacy } : {}), RequiresVerification: Access.RequiresVerification, Domains: Access.Domains.split(/[\s,;]+/).filter(Boolean) }, Start: { Privacy: Start.Privacy, RequiresVerification: Start.RequiresVerification, Domains: Start.Domains }, Labels: { Privacy: { Label: T("Who can join"), Show: (Value) => ({ public: T("Anyone can join"), private: T("Joining needs approval"), invite: T("By invitation only") })[Value as Privacy] }, RequiresVerification: { Label: T("Only verified residents can post"), Show: (Value) => (Value ? T("On") : T("Off")) }, Domains: { Label: T("Trusted email domains"), Show: (Value) => (Value as string[]).join(", ") } }, IsDirty: IsDirty(Access, { Privacy: Start.Privacy, RequiresVerification: Start.RequiresVerification, Domains: Start.Domains.join(", ") }) }}>
				<Field Label={T("Who can join")} Hint={!Start.IsOwner ? T("Only an owner can change this.") : { public: T("People nearby find it and join right away. Posts stay visible to members only."), private: T("People nearby find it, and you approve each person."), invite: T("Nobody can find it. People come in with a link or code from you.") }[Access.Privacy]}>
					<Select value={Access.Privacy} disabled={!Start.IsOwner} onChange={(Event) => SetAccess({ ...Access, Privacy: Event.target.value as Privacy })}><option value="public">{T("Anyone can join")}</option><option value="private">{T("Joining needs approval")}</option><option value="invite">{T("By invitation only")}</option></Select>
				</Field>
				{Access.Privacy === "public" && Start.Privacy !== "public" && <p className="rounded-md bg-amber-soft px-3.5 py-2.5 text-sm">{T("Anyone who joins can read earlier posts too. Tell your members before you open the community.")}</p>}
				<Switch Label={T("Only verified residents can post")} Hint={T("Others can read. You verify people one by one, with an invitation, or by their email address.")} Checked={Access.RequiresVerification} OnChange={(RequiresVerification) => SetAccess({ ...Access, RequiresVerification })} />
				<Field Label={T("Trusted email domains")} IsOptional={T("optional")} Hint={T("People with a confirmed address at these domains join right away and count as verified, for example school.sk.")}><Input value={Access.Domains} autoComplete="off" spellCheck={false} onChange={(Event) => SetAccess({ ...Access, Domains: Event.target.value })} /></Field>
			</Section>
			{Start.HasBranding && (
				<Section Id="look" Title={T("Look and shortcuts")} Save={{ CommunityId: Start.Id, Values: Look, Start: { Accent: Start.Accent, CoverId: Start.CoverId, Shortcuts: Start.Shortcuts }, Labels: { Accent: { Label: T("Accent color") }, CoverId: { Label: T("Cover photo") }, Shortcuts: { Label: T("Shortcuts"), Show: (Value) => (Value as { Label: string }[]).map((Item) => Item.Label).join(", ") } }, IsDirty: IsDirty(Look, { Accent: Start.Accent, CoverId: Start.CoverId, Shortcuts: Start.Shortcuts }) }}>
					<div role="radiogroup" onKeyDown={MoveRadio} aria-label={T("Accent color")}>
						<p className="mb-1.5 text-sm font-medium">{T("Accent color")}</p>
						<div className="flex flex-wrap gap-2">{Accents.map((Item) => <button key={Item.Key} type="button" role="radio" tabIndex={Look.Accent === Item.Key ? 0 : -1} aria-checked={Look.Accent === Item.Key} data-accent={Item.Key} onClick={() => SetLook({ ...Look, Accent: Item.Key as "green" })} className={Cx("inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11", Look.Accent === Item.Key ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-hover")}><span className="size-4 rounded-full bg-brand" aria-hidden />{Item.Label}</button>)}</div>
					</div>
					<ImagePicker Label={T("Cover photo")} Hint={T("A wide photo works best.")} Limit={1} Value={Look.CoverId ? [Look.CoverId] : []} OnChange={(Next) => SetLook({ ...Look, CoverId: Next[0] ?? null })} />
					<fieldset>
						<legend className="text-sm font-medium">{T("Shortcuts")}</legend>
						<p className="text-sm text-muted">{T("Links members need often, such as the building manager or the waste calendar.")}</p>
						<ul className="mt-2 space-y-2">
							{Look.Shortcuts.map((Item, Position) => {
								const Change = (Next: Partial<typeof Item>) => SetLook({ ...Look, Shortcuts: Look.Shortcuts.map((Other, Index) => (Index === Position ? { ...Other, ...Next } : Other)) });
								return (
									<li key={Position} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
										<Input aria-label={T("Name of shortcut {n}", { n: Position + 1 })} value={Item.Label} maxLength={40} placeholder={T("Name")} onChange={(Event) => Change({ Label: Event.target.value })} />
										<Input aria-label={T("Address of shortcut {n}", { n: Position + 1 })} value={Item.Url} type="url" placeholder="https://" className="order-last col-span-2 sm:order-none sm:col-span-1" onChange={(Event) => Change({ Url: Event.target.value })} />
										<div className="flex"><IconButton Label={T("Move up")} disabled={Position === 0} onClick={() => Move(Position, Position - 1)}><ArrowUp /></IconButton><IconButton Label={T("Move down")} disabled={Position === Look.Shortcuts.length - 1} onClick={() => Move(Position, Position + 1)}><ArrowDown /></IconButton><IconButton Label={T("Remove shortcut")} onClick={() => SetLook({ ...Look, Shortcuts: Look.Shortcuts.filter((_Unused, Index) => Index !== Position) })}><X /></IconButton></div>
									</li>
								);
							})}
						</ul>
						{Look.Shortcuts.length < 8 && <Button Size="sm" className="mt-2" Icon={<Plus />} onClick={() => SetLook({ ...Look, Shortcuts: [...Look.Shortcuts, { Label: "", Url: "" }] })}>{T("Add a shortcut")}</Button>}
					</fieldset>
				</Section>
			)}
		</div>
	);
}

export function OwnerTools(Props: { CommunityId: string; Name: string; Organization: string | null }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure } = useAction();
	const [Query, SetQuery] = useState("");
	const [Found, SetFound] = useState<{ Id: string; Name: string; Image: string | null; Role: keyof typeof Roles }[]>([]);
	const [Chosen, SetChosen] = useState<{ Id: string; Name: string } | null>(null);
	const [IsClosing, SetIsClosing] = useState(false);
	const [IsUnlinking, SetIsUnlinking] = useState(false);
	const [Typed, SetTyped] = useState("");
	useEffect(() => {
		if (Query.trim().length < 2) {
			SetFound([]);
			return;
		}
		let IsStale = false;
		const Timer = setTimeout(async () => {
			const Outcome = await SearchMembers(Props.CommunityId, Query).catch(() => null);
			if (!IsStale && Outcome?.Ok) SetFound(Outcome.Data);
		}, 250);
		return () => {
			IsStale = true;
			clearTimeout(Timer);
		};
	}, [Query, Props.CommunityId]);
	return (
		<>
			{Props.Organization && (
				<Section Id="organization" Title={T("Organization")} Text={T("The organization sees how many members, requests, reports, and issues there are, and its plan covers this community.")}>
					<p>{T("Linked to {name}", { name: Props.Organization })}</p>
					<Button onClick={() => SetIsUnlinking(true)}>{T("End the link")}</Button>
					<ConfirmDialog IsOpen={IsUnlinking} OnClose={() => SetIsUnlinking(false)} Title={T("End the link to {name}?", { name: Props.Organization })} Description={T("The organization no longer sees anything here. If its plan covered this community, the paid tools stop.")} ConfirmLabel={T("End the link")} OnConfirm={() => Run(() => EndOrganizationLink(Props.CommunityId), { Success: T("The link has ended.") })} />
				</Section>
			)}
			<Section Id="handover" Title={T("Hand over")} Text={T("The new owner gets every right, and you become an administrator.")}>
				<Field Label={T("Who takes over")}><Input type="search" value={Query} placeholder={T("Search by name")} onChange={(Event) => SetQuery(Event.target.value)} /></Field>
				{Found.length > 0 && <ul className="divide-y divide-line border-y border-line">{Found.map((Item) => <li key={Item.Id} className="flex items-center gap-3 py-2"><Avatar Name={Item.Name} Image={Item.Image} Size="sm" /><span className="min-w-0 flex-1 truncate">{Item.Name} {Item.Role !== "member" && <span className="text-sm text-muted">{T(Roles[Item.Role])}</span>}</span>{Item.Role !== "owner" && <Button Size="sm" aria-label={T("Hand over to {name}", { name: Item.Name })} onClick={() => SetChosen(Item)}>{T("Hand over")}</Button>}</li>)}</ul>}
			</Section>
			<Section Id="close" Title={T("Close the community")} Text={T("Everyone loses access to its posts, events, and listings. Members are told.")}>
				<Button className="text-danger" onClick={() => SetIsClosing(true)}>{T("Close {name}", { name: Props.Name })}</Button>
			</Section>
			<ConfirmDialog IsOpen={Chosen !== null} OnClose={() => SetChosen(null)} Title={T("Hand {community} over to {name}?", { community: Props.Name, name: Chosen?.Name ?? "" })} Description={[T("Only the new owner can give ownership back to you."), Props.Organization && T("The community stays linked to {name}. End the link first if the new owner should not have it. They can also end it later here in the settings.", { name: Props.Organization })].filter(Boolean).join(" ")} ConfirmLabel={T("Hand over")} OnConfirm={async () => {
				const Outcome = await Run(() => HandOverTo(Props.CommunityId, Chosen!.Id), { Success: T("{name} is the new owner.", { name: Chosen!.Name }) });
				if (Outcome.Ok) SetQuery("");
			}} />
			<Dialog Size="sm" IsOpen={IsClosing} OnClose={() => { SetIsClosing(false); SetTyped(""); }} Title={T("Close {name}?", { name: Props.Name })} Footer={<><Button onClick={() => SetIsClosing(false)}>{T("Cancel")}</Button><Button Kind="danger" IsLoading={IsWorking} disabled={Typed.trim() !== Props.Name} onClick={async () => {
				const Outcome = await Run(() => Close(Props.CommunityId, Typed), { IsInline: true, Success: T("The community is closed.") });
				if (Outcome.Ok) {
					Router.push("/communities");
					Router.refresh();
				}
			}}>{T("Close the community")}</Button></>}>
				<p className="mb-4 text-muted">{T("You cannot undo this yourself. If you just want to step back, hand the community over instead.")}</p>
				<Field Label={T("Type {name} to confirm", { name: Props.Name })} Error={Failure?.Error}><Input value={Typed} autoComplete="off" onChange={(Event) => SetTyped(Event.target.value)} /></Field>
			</Dialog>
		</>
	);
}
