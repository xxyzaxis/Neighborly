"use client";

import { Baby, Building2, CalendarHeart, Check, Clock, Dumbbell, HandHeart, Landmark, PawPrint, Recycle, Sprout, Store, Trees, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { HomeFields } from "@/features/community/home-fields";
import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { Interests } from "@/lib/catalog";
import type { PlaceOption } from "@/server/services/places";
import { Button } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Avatar, Notice } from "@/ui/display";
import { Checkbox, Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { CompleteOnboarding, JoinNearby, RedeemCode, SaveInterests, SavePlace, SaveProfile, SkipTo, StartOnboarding } from "./actions";
import { TermsLabel } from "./auth-forms";
import { WithNext } from "./next";
import { PhotoField } from "./photo-field";
import { PlacePicker } from "./place-picker";

const KindIcons = { neighborhood: Trees, building: Building2, group: Users, municipality: Landmark };
const InterestIcons = { events: CalendarHeart, families: Baby, sports: Dumbbell, pets: PawPrint, gardening: Sprout, helping: HandHeart, second_hand: Recycle, businesses: Store };

type Step = "welcome" | "place" | "communities" | "profile" | "interests";

function useSteps(Next: string) {
	const Router = useRouter();
	const Href = (Target: Step, To: string) => `${WithNext("/onboarding", To)}${To === "/home" ? "?" : "&"}step=${Target}`;
	return { GoTo: (Target: Step, To = Next) => { Router.push(Href(Target, To)); }, Finish: (Target: string) => location.assign(Target) };
}

function Bar(Props: { children: ReactNode }) {
	return <div className="sticky bottom-0 z-20 -mx-5 mt-10 flex flex-wrap items-center gap-2 border-t border-line bg-canvas px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:px-0 sm:py-0">{Props.children}</div>;
}

export function WelcomeStep(Props: { Next: string; NeedsTerms: boolean; Invited: { Name: string; NeedsApproval: boolean } | null; IsConfirmed: boolean }) {
	const T = useT();
	const { GoTo } = useSteps(Props.Next);
	const { Run, IsWorking, Failure } = useAction();
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		const Values = new FormData(Event.currentTarget);
		const Outcome = await Run(() => StartOnboarding(Props.NeedsTerms ? { IsAdult: Values.has("adult"), HasAccepted: Values.has("terms") } : null, Props.Next), { IsInline: true });
		if (Outcome.Ok) GoTo("place", Outcome.Data.Next);
	};
	const Legal = (Label: string, Href: string) => <a href={Href} target="_blank" className="font-medium text-brand-ink underline underline-offset-2">{Label}</a>;
	return (
		<form method="post" onSubmit={Submit}>
			{Props.Invited && <Notice Tone="brand" className="mb-6" Title={T("You are joining {name}", { name: Props.Invited.Name })}>{!Props.IsConfirmed ? T("We keep your invitation. You join as soon as your email is confirmed.") : Props.Invited.NeedsApproval ? T("We ask the administrators for you as soon as you continue.") : Props.Next.startsWith("/join/") ? T("You are in as soon as you continue. You do not need the code again.") : T("You are in as soon as you continue.")}</Notice>}
			<dl className="divide-y divide-line border-y border-line">
				{[
					[T("Your name, not your address"), T("Neighbors see the name and photo you choose. Never your email or where exactly you live.")],
					[T("Only people from your communities"), T("What you write is seen by members of that community, not by the whole internet.")],
					[T("Quiet by default"), T("You choose what reaches you. There is no endless feed to keep you here.")],
				].map(([Title, Text]) => <div key={Title} className="py-4"><dt className="font-medium">{Title}</dt><dd className="mt-0.5 text-muted">{Text}</dd></div>)}
			</dl>
			{Props.NeedsTerms && (
				<div className="mt-5 space-y-1">
					<Checkbox name="adult" required Label={T("I am 18 or older")} />
					<Checkbox name="terms" required Label={<TermsLabel Links={[Legal(T("terms"), "/terms"), Legal(T("community guidelines"), "/guidelines")]} />} />
				</div>
			)}
			{Failure && <p role="alert" className="mt-3 text-sm text-danger">{Failure.Error}</p>}
			<Bar><Button type="submit" Kind="primary" Size="lg" IsLoading={IsWorking} className="max-sm:flex-1">{T("Get started")}</Button></Bar>
		</form>
	);
}

export function PlaceStep(Props: { Next: string; Place: PlaceOption | null }) {
	const T = useT();
	const { GoTo } = useSteps(Props.Next);
	const { Run, IsWorking } = useAction();
	const [Chosen, SetChosen] = useState(Props.Place);
	const [IsMissing, SetIsMissing] = useState(false);
	const Root = useRef<HTMLDivElement>(null);
	const Save = async () => {
		if (!Chosen) {
			SetIsMissing(true);
			Root.current?.querySelector("input")?.focus();
			return;
		}
		if ((await Run(() => SavePlace(Chosen.Id))).Ok) GoTo("communities");
	};
	return (
		<>
			<div ref={Root}><PlacePicker Label={T("Where do you live?")} Value={Chosen} OnChange={(Next) => { SetChosen(Next); SetIsMissing(false); }} CanLocate Size="lg" Error={IsMissing && !Chosen ? T("Choose a place from the list to continue, or skip this step.") : null} /></div>
			<Bar>
				<Button Kind="primary" Size="lg" IsLoading={IsWorking} onClick={Save} className="max-sm:flex-1">{T("Continue")}</Button>
				<Button Kind="ghost" Size="lg" onClick={async () => (await Run(() => SkipTo("communities"))).Ok && GoTo("communities")}>{T("Skip for now")}</Button>
			</Bar>
		</>
	);
}

type Nearby = { Id: string; Name: string; Kind: keyof typeof KindIcons; Privacy: string; Description: string; LogoId: string | null; PlaceName: string; Members: number; Status: "active" | "pending" | "banned" | null };

export function CommunitiesStep(Props: { Next: string; PlaceName: string | null; Nearby: Nearby[]; Mine: { Id: string; Name: string; IsPending: boolean; AwaitsEmail: boolean }[]; Code: string }) {
	const T = useT();
	const { GoTo } = useSteps(Props.Next);
	const { Run, IsWorking, Failure } = useAction();
	const [Joining, SetJoining] = useState<string | null>(null);
	const [Code, SetCode] = useState(Props.Code);
	const [CodeError, SetCodeError] = useState<string | null>(null);
	const [Asking, SetAsking] = useState<Nearby | null>(null);
	const [Note, SetNote] = useState("");
	const [Home, SetHome] = useState({ Flat: "", Entrance: "" });
	const Others = Props.Nearby.filter((Row) => Row.Status === null);
	const Join = async (Row: Nearby) => {
		SetJoining(Row.Id);
		const Outcome = await Run(() => JoinNearby(Row.Id, Note, Home), { IsInline: Row.Privacy !== "public", Success: Row.Privacy === "public" ? T("You joined {name}", { name: Row.Name }) : T("Request sent to {name}", { name: Row.Name }) });
		SetJoining(null);
		if (!Outcome.Ok) return;
		SetAsking(null);
		SetNote("");
		SetHome({ Flat: "", Entrance: "" });
	};
	return (
		<>
			{Props.Mine.length > 0 && (
				<ul className="mb-8 divide-y divide-line border-y border-line">
					{Props.Mine.map((Row) => (
						<li key={Row.Id} className="flex min-h-12 items-center gap-3 py-2">
							{Row.IsPending ? <Clock className="size-[18px] shrink-0 text-amber" aria-hidden /> : <Check className="size-[18px] shrink-0 text-brand" aria-hidden />}
							<span className="min-w-0 flex-1 truncate font-medium">{Row.Name}</span>
							<span className="text-sm text-muted">{Row.AwaitsEmail ? T("Confirm your email to get in") : Row.IsPending ? T("Waiting for approval") : T("You are in")}</span>
						</li>
					))}
				</ul>
			)}
			<form method="post" className="mb-9" onSubmit={async (Event) => {
				Event.preventDefault();
				SetCodeError(null);
				const Outcome = await Run(() => RedeemCode(Code), { IsInline: true });
				if (Outcome.Ok) SetCode("");
				else SetCodeError(Outcome.Error);
			}}>
				<Field Label={T("Do you have an invitation code?")} Hint={T("It is on the poster in your entrance or in the message from a neighbor.")} Error={CodeError}>
					<div className="flex gap-2">
						<CodeInput Value={Code} OnChange={SetCode} />
						<Button type="submit" Kind={Others.length === 0 ? "primary" : "secondary"} className="h-11" disabled={Code.trim().length < 4} IsLoading={IsWorking && !Joining}>{T("Use code")}</Button>
					</div>
				</Field>
			</form>
			{Others.length > 0 ? (
				<section>
					<h2 className="text-lg">{T("Communities near {place}", { place: Props.PlaceName ?? "" })}</h2>
					<ul className="mt-2 divide-y divide-line border-y border-line">
						{Others.map((Row) => {
							const Icon = KindIcons[Row.Kind];
							return (
								<li key={Row.Id} className="flex items-start gap-3 py-4">
									{Row.LogoId ? <Avatar Name={Row.Name} Image={Row.LogoId} IsSquare /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-ink"><Icon className="size-5" aria-hidden /></span>}
									<div className="min-w-0 flex-1">
										<p className="font-medium">{Row.Name}</p>
										{Row.Description && <p lang={LangOf(Row.Description, T.Language)} className="line-clamp-2 text-sm text-muted">{Row.Description}</p>}
										<p className="mt-0.5 text-sm text-muted">{T.Count(Row.Members, "{n} member", "{n} members")}</p>
									</div>
									<Button aria-label={Row.Privacy === "public" ? T("Join {name}", { name: Row.Name }) : T("Ask to join {name}", { name: Row.Name })} IsLoading={Joining === Row.Id} disabled={Joining !== null} onClick={() => (Row.Privacy === "public" ? Join(Row) : SetAsking(Row))}>{Row.Privacy === "public" ? T("Join") : T("Ask to join")}</Button>
								</li>
							);
						})}
					</ul>
				</section>
			) : (
				<section className="rounded-lg bg-sunken px-5 py-5">
					<h2 className="text-lg">{Props.PlaceName ? T("Nobody has started one near {place} yet", { place: Props.PlaceName }) : T("Tell us where you live to see communities")}</h2>
					<p className="mt-1 text-muted">{Props.PlaceName ? T("You could be the first. Start with your building or street, it takes two minutes and it is free.") : T("Go back a step and choose a place, or use an invitation code.")}</p>
				</section>
			)}
			<Dialog
				IsOpen={Asking !== null}
				OnClose={() => SetAsking(null)}
				Title={T("Ask to join {name}", { name: Asking?.Name ?? "" })}
				Description={T("An administrator will look at your request.")}
				Footer={<><Button onClick={() => SetAsking(null)}>{T("Cancel")}</Button><Button Kind="primary" IsLoading={IsWorking} onClick={() => Asking && Join(Asking)}>{T("Send request")}</Button></>}
			>
				{Asking?.Kind === "building" && <HomeFields Value={Home} OnChange={SetHome} className="mb-4" />}
				<Field Label={T("Note for the administrator")} IsOptional={T("optional")} Hint={Asking?.Kind === "building" ? T("Who you are and since when you live here. Only administrators see it, and it is deleted once they decide.") : T("Only administrators see it, and it is deleted once they decide.")} Error={Asking ? Failure?.Error : null}>
					<Textarea value={Note} maxLength={300} onChange={(Event) => SetNote(Event.target.value)} />
				</Field>
			</Dialog>
			<Bar>
				<Button Kind="primary" Size="lg" onClick={async () => (await Run(() => SkipTo("profile"))).Ok && GoTo("profile")} className="max-sm:flex-1">{T("Continue")}</Button>
				<p className="text-sm text-muted max-sm:w-full max-sm:text-center">{T("You can start a community of your own after the last step.")}</p>
			</Bar>
		</>
	);
}

function CodeInput(Props: { Value: string; OnChange: (Value: string) => void }) {
	const T = useT();
	return <Input value={Props.Value} onChange={(Event) => Props.OnChange(Event.target.value.toUpperCase())} placeholder={T("For example AB10 CD01")} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={60} className="h-11 font-mono tracking-wide" />;
}

export function ProfileStep(Props: { Next: string; Name: string; Bio: string; PhotoId: string | null }) {
	const T = useT();
	const { GoTo } = useSteps(Props.Next);
	const { Run, IsWorking, ErrorFor } = useAction();
	const [Name, SetName] = useState(Props.Name);
	const [Bio, SetBio] = useState(Props.Bio);
	const [PhotoId, SetPhotoId] = useState(Props.PhotoId);
	return (
		<form method="post" className="space-y-6" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => SaveProfile({ Name, Bio }, "interests"), { IsInline: true });
			if (Outcome.Ok) GoTo("interests");
		}}>
			<PhotoField Name={Name} Value={PhotoId} OnChange={SetPhotoId} />
			<Field Label={T("Your name")} Error={ErrorFor("Name")}><Input name="name" autoComplete="name" required maxLength={60} value={Name} onChange={(Event) => SetName(Event.target.value)} /></Field>
			<Field Label={T("A sentence about you")} IsOptional={T("optional")} Hint={T("What you do, what you like, what you can help with. Leave out your address and phone number.")} Error={ErrorFor("Bio")}><Textarea rows={3} maxLength={400} value={Bio} onChange={(Event) => SetBio(Event.target.value)} /></Field>
			<Bar><Button type="submit" Kind="primary" Size="lg" IsLoading={IsWorking} className="max-sm:flex-1">{T("Continue")}</Button></Bar>
		</form>
	);
}

export function InterestsStep(Props: { Next: string; Chosen: string[]; HasCommunity: boolean }) {
	const T = useT();
	const { Finish } = useSteps(Props.Next);
	const { Run, IsWorking } = useAction();
	const [Chosen, SetChosen] = useState(Props.Chosen);
	const Complete = async (Target: string, IsSaving: boolean) => {
		if (IsSaving && !(await Run(() => SaveInterests(Chosen))).Ok) return;
		if ((await Run(() => CompleteOnboarding())).Ok) Finish(Target);
	};
	return (
		<>
			<ul className="grid gap-2 sm:grid-cols-2">
				{(Object.keys(Interests) as (keyof typeof Interests)[]).map((Key) => {
					const Icon = InterestIcons[Key];
					const IsOn = Chosen.includes(Key);
					return (
						<li key={Key}>
							<button type="button" role="checkbox" aria-checked={IsOn} onClick={() => SetChosen(IsOn ? Chosen.filter((Item) => Item !== Key) : [...Chosen, Key])} className={Cx("flex h-14 w-full items-center gap-3 rounded-md border px-4 text-left font-medium transition-colors", IsOn ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface hover:bg-hover")}>
								<Icon className={Cx("size-5 shrink-0", !IsOn && "text-muted")} aria-hidden />
								<span className="flex-1">{T(Interests[Key])}</span>
								{IsOn && <Check className="size-4" aria-hidden />}
							</button>
						</li>
					);
				})}
			</ul>
			<Bar>
				<Button Kind="primary" Size="lg" IsLoading={IsWorking} onClick={() => Complete(Props.Next, true)} className="max-sm:flex-1">{T("Open Neighborly")}</Button>
				{Props.HasCommunity ? <Button Kind="ghost" Size="lg" disabled={IsWorking} onClick={() => Complete(Props.Next, false)}>{T("Skip")}</Button> : <Button Size="lg" disabled={IsWorking} onClick={() => Complete("/communities/new", true)}>{T("Start a community")}</Button>}
			</Bar>
		</>
	);
}
