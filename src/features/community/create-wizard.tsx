"use client";

import { ArrowRight, Building2, Check, Printer, Trees, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { PlacePicker } from "@/features/account/place-picker";
import { useT } from "@/i18n/client";
import { Interests } from "@/lib/catalog";
import type { PlaceOption } from "@/server/services/places";
import { Button, LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Skeleton } from "@/ui/display";
import { Checkbox, Field, Input, Select, Textarea } from "@/ui/form";
import { FocusProblem, useAction } from "@/ui/toast";

import { AddInvitation, Create, FindSimilar, SetCodeAccess } from "./actions";
import { AccessChoice } from "./invitation-list";
import { EmailInvitations, ShareLink } from "./invite-tools";
import type { Privacy } from "./labels";
import { SuggestRules, SuggestStarters, SuggestWelcome, type Starter } from "./templates";

type Kind = "neighborhood" | "building" | "group";

function Options<Value extends string>(Props: { Label: string; Name: string; Value: Value | null; Items: { Value: Value; Label: string; Hint: string; Icon?: typeof Trees }[]; OnChange: (Next: Value) => void }) {
	return (
		<fieldset>
			<legend className="mb-1.5 text-sm font-medium">{Props.Label}</legend>
			<div className="divide-y divide-line rounded-lg border border-line bg-surface">
				{Props.Items.map((Item) => (
					<label key={Item.Value} className="flex cursor-pointer items-start gap-3 px-4 py-3 first:rounded-t-lg last:rounded-b-lg has-checked:bg-brand-soft">
						<input type="radio" name={Props.Name} checked={Props.Value === Item.Value} onChange={() => Props.OnChange(Item.Value)} className="mt-1 size-4 shrink-0 accent-brand" />
						<span className="min-w-0 flex-1"><span className="block font-medium">{Item.Label}</span><span className="block text-sm text-muted">{Item.Hint}</span></span>
						{Item.Icon && <Item.Icon className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />}
					</label>
				))}
			</div>
		</fieldset>
	);
}

export function CreateWizard(Props: { Place: PlaceOption | null }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Heading = useRef<HTMLHeadingElement>(null);
	const [Step, SetStep] = useState(0);
	const [Kind, SetKind] = useState<Kind>("building");
	const [Name, SetName] = useState("");
	const [Place, SetPlace] = useState(Props.Place);
	const [Topic, SetTopic] = useState("");
	const [Privacy, SetPrivacy] = useState<Privacy>("private");
	const [Description, SetDescription] = useState("");
	const [Rules, SetRules] = useState<string | null>(null);
	const [Welcome, SetWelcome] = useState<string | null>(null);
	const [Starters, SetStarters] = useState<Starter[] | null>(null);
	const [Similar, SetSimilar] = useState<{ Slug: string; Name: string; Members: number; PlaceName: string | null }[]>([]);
	const [Created, SetCreated] = useState<{ Id: string; Slug: string } | null>(null);
	const [Invited, SetInvited] = useState<{ Id: string; Code: string; Url: string } | null>(null);
	const [IsDirect, SetIsDirect] = useState(false);
	const [Problem, SetProblem] = useState<{ Field: string; Text: string } | null>(null);
	const CurrentRules = Rules ?? SuggestRules(T, Kind);
	const CurrentWelcome = Welcome ?? SuggestWelcome(T, Kind, Name.trim());
	const CurrentStarters = Starters ?? SuggestStarters(T, Kind, Name.trim());
	const Titles = [T("What are you starting?"), T("Who is it for?"), T("How do you want to live together?"), T("The first posts"), T("Invite the first neighbors")];
	useEffect(() => {
		if (Step > 0) Heading.current?.focus();
		window.scrollTo({ top: 0 });
	}, [Step]);
	useEffect(() => {
		if (Name.trim().length < 3 || !Place) {
			SetSimilar([]);
			return;
		}
		let IsStale = false;
		const Timer = setTimeout(async () => {
			const Outcome = await FindSimilar({ Name, PlaceId: Place.Id }).catch(() => null);
			if (!IsStale && Outcome?.Ok) SetSimilar(Outcome.Data);
		}, 400);
		return () => {
			IsStale = true;
			clearTimeout(Timer);
		};
	}, [Name, Place]);
	const ChooseKind = (Next: Kind) => {
		SetKind(Next);
		SetPrivacy(Next === "building" ? "private" : "public");
		SetRules(null);
		SetWelcome(null);
		SetStarters(null);
	};
	const Refuse = (Field: string, Text: string) => {
		SetProblem({ Field, Text });
		FocusProblem(document);
	};
	const MovedAt = useRef(0);
	const Move = (Work: () => void) => {
		if (Date.now() - MovedAt.current < 600) return;
		MovedAt.current = Date.now();
		Work();
	};
	const GoTo = (Next: number) => Move(() => {
		SetStep(Next);
		history.pushState({ ...history.state, Step: Next }, "");
	});
	useEffect(() => {
		const Return = (Event: PopStateEvent) => SetStep((Current) => (Current === 4 ? Current : Math.min(Current, Number(Event.state?.Step ?? 0))));
		window.addEventListener("popstate", Return);
		return () => window.removeEventListener("popstate", Return);
	}, []);
	const Continue = async () => {
		if (Date.now() - MovedAt.current < 600) return;
		SetProblem(null);
		if (Step === 0 && Name.trim().length < 3) return Refuse("Name", T("Give the community a name with at least 3 characters."));
		if (Step === 0 && Kind !== "group" && !Place) return Refuse("PlaceId", T("Choose a place from the list."));
		if (Step < 3) return GoTo(Step + 1);
		const Outcome = await Run(() => Create({ Kind, Name, PlaceId: Place?.Id ?? null, Privacy, Topic: Kind === "group" ? (Topic as "") : "", Description, Rules: CurrentRules, WelcomeMessage: CurrentWelcome, Starters: CurrentStarters.filter((Item) => Item.IsOn && Item.Body.trim()).map(({ Category, Title, Body }) => ({ Category, Title, Body })) }), { IsInline: true });
		if (!Outcome.Ok) return;
		SetCreated(Outcome.Data);
		SetStep(4);
		const Invitation = await Run(() => AddInvitation(Outcome.Data.Id, { Label: T("First neighbors") }), { IsInline: true });
		if (Invitation.Ok) SetInvited(Invitation.Data);
	};
	return (
		<div>
			<p className="text-sm text-muted">{T("Step {n} of {total}", { n: Step + 1, total: 5 })}</p>
			<div aria-hidden className="mt-2 mb-5 grid grid-cols-5 gap-1.5">{Titles.map((Title, Position) => <span key={Title} className={Cx("h-1 rounded-sm", Position <= Step ? "bg-brand" : "bg-line")} />)}</div>
			<h1 ref={Heading} tabIndex={-1} className="mb-5 text-2xl outline-none">{Titles[Step]}</h1>
			<form noValidate className="space-y-5" onSubmit={(Event) => { Event.preventDefault(); void Continue(); }} hidden={Step === 4}>
				{Step === 0 && (
					<>
						<Options Label={T("Kind of community")} Name="kind" Value={Kind} OnChange={ChooseKind} Items={[
							{ Value: "building", Label: T("A building"), Hint: T("Residents of one house or block"), Icon: Building2 },
							{ Value: "neighborhood", Label: T("A neighborhood"), Hint: T("Streets, a quarter, or a village"), Icon: Trees },
							{ Value: "group", Label: T("A group"), Hint: T("Parents, runners, gardeners, anything you share"), Icon: Users },
						]} />
						<Field Label={T("Name")} Hint={Kind === "building" ? T("Most buildings use their street and number, such as Lipová 12.") : undefined} Error={Problem?.Field === "Name" ? Problem.Text : null}>
							<Input value={Name} maxLength={60} autoComplete="off" onChange={(Event) => SetName(Event.target.value)} />
						</Field>
						<div>
							<PlacePicker Label={Kind === "group" ? `${T("Place")} (${T("optional")})` : T("Place")} Hint={T("We show only the town or district, never an address.")} Value={Place} OnChange={SetPlace} Error={Problem?.Field === "PlaceId" && !Place ? Problem.Text : null} />
						</div>
						{Similar.length > 0 && (
							<div className="rounded-lg bg-amber-soft px-4 py-3.5">
								<p className="font-medium">{T("Is it one of these communities?")}</p>
								<ul className="mt-1">{Similar.map((Item) => <li key={Item.Slug}><Link href={`/c/${Item.Slug}`} className="inline-flex min-h-9 items-center gap-2 underline underline-offset-2">{Item.Name}</Link> <span className="text-sm text-muted">{T.Count(Item.Members, "{n} member", "{n} members")}</span></li>)}</ul>
							</div>
						)}
						{Kind === "group" && (
							<Field Label={T("Topic")} IsOptional={T("optional")}>
								<Select value={Topic} onChange={(Event) => SetTopic(Event.target.value)}><option value="">{T("No topic")}</option>{Object.entries(Interests).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}</Select>
							</Field>
						)}
						<p className="text-sm text-muted">{T("Do you represent a town or municipality? We check official communities by hand, so residents can rely on them.")} <Link href="/support" className="underline underline-offset-2">{T("Write to us")}</Link></p>
					</>
				)}
				{Step === 1 && (
					<>
						<Options Label={T("Who can join")} Name="privacy" Value={Privacy} OnChange={SetPrivacy} Items={[
							{ Value: "public", Label: T("Anyone can join"), Hint: T("People nearby find it and join right away. Posts stay visible to members only.") },
							{ Value: "private", Label: T("Joining needs approval"), Hint: T("People nearby find it, and you approve each person.") },
							{ Value: "invite", Label: T("By invitation only"), Hint: T("Nobody can find it. People come in with a link or code from you.") },
						]} />
						<Field Label={T("Short description")} IsOptional={T("optional")} Hint={Privacy === "invite" ? T("People with an invitation see it before they join.") : T("Everyone can see this, so leave out addresses and phone numbers.")}>
							<Textarea value={Description} maxLength={600} onChange={(Event) => SetDescription(Event.target.value)} placeholder={Kind === "building" ? T("48 flats, one elevator, a shared courtyard.") : undefined} />
						</Field>
					</>
				)}
				{Step === 2 && (
					<>
						<Field Label={T("Rules")} Hint={T("One rule per line. These are suggestions, so change whatever does not fit.")}><Textarea value={CurrentRules} maxLength={4000} onChange={(Event) => SetRules(Event.target.value)} className="min-h-44" /></Field>
						<Field Label={T("Welcome message")} Hint={T("New members see this when they arrive.")}><Textarea value={CurrentWelcome} maxLength={1200} onChange={(Event) => SetWelcome(Event.target.value)} /></Field>
					</>
				)}
				{Step === 3 && (
					<>
						<p className="text-muted">{T("An empty page is hard to start on. These go out under your name, and you can edit every word.")}</p>
						<ul className="divide-y divide-line border-y border-line">
							{CurrentStarters.map((Item, Position) => {
								const Patch = (Next: Partial<Starter>) => SetStarters(CurrentStarters.map((Other, Index) => (Index === Position ? { ...Other, ...Next } : Other)));
								return (
									<li key={Position} className="py-4">
										<Checkbox Label={<><span className="font-medium">{Item.Category === "announcement" ? T("Announcement") : T("Question")}</span>{!Item.IsOn && <span className="text-muted">: {Item.Title}</span>}</>} checked={Item.IsOn} onChange={(Event) => Patch({ IsOn: Event.target.checked })} />
										{Item.IsOn && (
											<div className="mt-2 space-y-3 sm:pl-7">
												<Field Label={T("Title")}><Input value={Item.Title} maxLength={120} onChange={(Event) => Patch({ Title: Event.target.value })} /></Field>
												<Field Label={T("Text")}><Textarea value={Item.Body} maxLength={3000} onChange={(Event) => Patch({ Body: Event.target.value })} /></Field>
											</div>
										)}
									</li>
								);
							})}
						</ul>
					</>
				)}
				{Failure && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				<div className="flex justify-between gap-3 border-t border-line pt-5">
					{Step > 0 ? <Button onClick={() => Move(() => history.back())}>{T("Back")}</Button> : <span />}
					<Button type="submit" Kind="primary" IsLoading={IsWorking}>{Step === 3 ? T("Create {name}", { name: Name.trim() }) : T("Continue")}</Button>
				</div>
			</form>
			{Step === 4 && Created && (
				<div className="space-y-7">
					<p className="flex items-start gap-2.5"><Check className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden /><span>{T("{name} is ready. Communities come alive with about ten people, so start with those you already know.", { name: Name.trim() })}</span></p>
					{Invited ? <ShareLink Url={Invited.Url} Code={Invited.Code} Name={Name.trim()} /> : Failure ? <p role="alert" className="text-danger">{Failure.Error}</p> : <Skeleton className="h-44" />}
					{Invited && Privacy === "private" && (
						<div>
							<AccessChoice Value={IsDirect ? "direct" : "approval"} NeedsApproval HasVerified={false} OnChange={async (Next) => {
								SetIsDirect(Next === "direct");
								const Outcome = await Run(() => SetCodeAccess(Invited.Id, Next === "direct"));
								if (!Outcome.Ok) SetIsDirect(Next !== "direct");
							}} />
							<p className="mt-1 text-sm text-muted">{T("This applies to the code above and to its poster.")}</p>
						</div>
					)}
					{Invited && <p><LinkButton href={`/c/${Created.Slug}/manage/invitations/${Invited.Id}`} Icon={<Printer />}>{T("Print a poster for the entrance")}</LinkButton></p>}
					<details className="border-t border-line pt-4">
						<summary className="min-h-9 font-medium">{T("Invite by email")}</summary>
						<div className="mt-3"><EmailInvitations CommunityId={Created.Id} /></div>
					</details>
					<div className="flex justify-end border-t border-line pt-5"><LinkButton Kind="primary" href={`/c/${Created.Slug}`}>{T("Open {name}", { name: Name.trim() })}<ArrowRight /></LinkButton></div>
				</div>
			)}
		</div>
	);
}
