"use client";

import { Download, LogOut, Monitor, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

import { SetLanguage, SetTheme } from "@/app/actions";
import { useT } from "@/i18n/client";
import { AuthClient, SignOut } from "@/lib/auth-client";
import { Interests } from "@/lib/catalog";
import type { PlaceOption } from "@/server/services/places";
import { Button, LinkButton } from "@/ui/button";
import { Avatar, Badge, Notice } from "@/ui/display";
import { Cx } from "@/ui/cx";
import { Dialog } from "@/ui/dialog";
import { Choices, Field, Input, Select, Switch, Textarea } from "@/ui/form";
import { Ago } from "@/ui/time";
import { useAction, useToast } from "@/ui/toast";

import { DeleteMyAccount, Disconnect, Relate, RequestEmailChange, SaveInterests, SavePassword, SavePlace, SavePrivacy, SaveProfile, SendTicket, SignOutDevice } from "./actions";
import { PasswordInput } from "./auth-forms";
import { SupportTopics } from "./labels";
import { PhotoField } from "./photo-field";
import { PlacePicker } from "./place-picker";

export function Section(Props: { Title: string; Text?: ReactNode; children?: ReactNode; className?: string }) {
	return (
		<section className={Cx("border-t border-line py-7 first:border-0 first:pt-0 [header+&]:border-0 [header+&]:pt-1", Props.className)}>
			<h2 className="text-lg">{Props.Title}</h2>
			{Props.Text && <div className="mt-1 max-w-prose text-muted">{Props.Text}</div>}
			{Props.children && <div className="mt-4">{Props.children}</div>}
		</section>
	);
}

export function ProfileForm(Props: { Name: string; Bio: string; PhotoId: string | null; Interests: string[]; Place: PlaceOption | null }) {
	const T = useT();
	const { Run, IsWorking, ErrorFor } = useAction();
	const [Name, SetName] = useState(Props.Name);
	const [Bio, SetBio] = useState(Props.Bio);
	const [PhotoId, SetPhotoId] = useState(Props.PhotoId);
	const [Chosen, SetChosen] = useState(Props.Interests);
	const [Place, SetPlace] = useState(Props.Place);
	const [PlaceRound, SetPlaceRound] = useState(0);
	const ClearPlace = () => {
		SetPlace(null);
		SetPlaceRound(PlaceRound + 1);
	};
	return (
		<>
			<form method="post" className="space-y-6" onSubmit={(Event) => {
				Event.preventDefault();
				void Run(() => SaveProfile({ Name, Bio }), { Success: T("Profile saved") });
			}}>
				<PhotoField Name={Name} Value={PhotoId} OnChange={SetPhotoId} />
				<Field Label={T("Your name")} Error={ErrorFor("Name")}><Input name="name" autoComplete="name" required maxLength={60} value={Name} onChange={(Event) => SetName(Event.target.value)} /></Field>
				<Field Label={T("A sentence about you")} IsOptional={T("optional")} Hint={T("What you do, what you like, what you can help with. Leave out your address and phone number.")} Error={ErrorFor("Bio")}><Textarea rows={3} maxLength={400} value={Bio} onChange={(Event) => SetBio(Event.target.value)} /></Field>
				<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Save")}</Button>
			</form>
			<div className="mt-9">
				<Section Title={T("Interests")} Text={T("Shown on your profile and used to order what you see first.")} className="first:border-t first:pt-7">
					<Choices IsMultiple Label={T("Interests")} Options={(Object.keys(Interests) as (keyof typeof Interests)[]).map((Value) => ({ Value: Value as string, Label: T(Interests[Value]) }))} Selected={Chosen} OnChange={async (Next) => {
						const Before = Chosen;
						SetChosen(Next);
						if (!(await Run(() => SaveInterests(Next))).Ok) SetChosen(Before);
					}} />
				</Section>
				<Section Title={T("Where you live")} Text={T("Used to show what is nearby. Other people do not see it.")}>
					<PlacePicker key={PlaceRound} Label={T("Town or neighborhood")} Value={Place} CanLocate OnChange={(Next) => {
						SetPlace(Next);
						if (Next) void Run(() => SavePlace(Next.Id), { Success: T("Place saved") });
					}} />
					{Place && <Button Kind="ghost" className="mt-2 -ml-4" onClick={async () => (await Run(() => SavePlace(null), { Success: T("Place removed") })).Ok && ClearPlace()}>{T("Remove my place")}</Button>}
				</Section>
			</div>
		</>
	);
}

export function AppearanceForm(Props: { Theme: "system" | "light" | "dark" }) {
	const T = useT();
	const Router = useRouter();
	const { Run } = useAction();
	const [Theme, SetChoice] = useState(Props.Theme);
	const Apply = async (Next: "system" | "light" | "dark") => {
		SetChoice(Next);
		const Root = document.documentElement;
		Root.dataset.themeChoice = Next;
		Root.dataset.theme = Next === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : Next;
		await Run(() => SetTheme(Next));
		Router.refresh();
	};
	return (
		<>
			<Section Title={T("Language")} Text={T("Emails and notifications use it too. Posts stay in the language they were written in.")}>
				<Choices Label={T("Language")} Options={[{ Value: "en" as const, Label: "English" }, { Value: "sk" as const, Label: "Slovenčina" }]} Selected={[T.Language]} OnChange={async ([Next]) => (await Run(() => SetLanguage(Next!))).Ok && Router.refresh()} />
			</Section>
			<Section Title={T("Theme")}>
				<Choices Label={T("Theme")} Options={[{ Value: "system" as const, Label: T("Same as device") }, { Value: "light" as const, Label: T("Light") }, { Value: "dark" as const, Label: T("Dark") }]} Selected={[Theme]} OnChange={([Next]) => Apply(Next!)} />
			</Section>
		</>
	);
}

type Privacy = { ShowCommunities: boolean; ShowPosts: boolean; ShowListings: boolean; ShowReadStatus: boolean; AnalyticsConsent: boolean; AllowMessages: string };

export function PrivacyForm(Props: { Initial: Privacy }) {
	const T = useT();
	const { Run } = useAction();
	const [Values, SetValues] = useState(Props.Initial);
	const Change = async (Next: Partial<Privacy>) => {
		const Before = Values;
		SetValues({ ...Values, ...Next });
		if (!(await Run(() => SavePrivacy(Next as Parameters<typeof SavePrivacy>[0]), { Success: T("Saved") })).Ok) SetValues(Before);
	};
	const Toggle = (Key: Exclude<keyof Privacy, "AllowMessages">, Label: string, Hint: string) => <Switch Label={Label} Hint={Hint} Checked={Values[Key]} OnChange={(Value) => Change({ [Key]: Value })} />;
	return (
		<>
			<Section Title={T("On your profile")} Text={T("Only people who share a community with you can open your profile. Neighbors can follow you to see your posts sooner. We do not notify you about it.")}>
				<div className="divide-y divide-line">
					{Toggle("ShowPosts", T("Show my posts"), T("Neighbors still see them in the community where you posted."))}
					{Toggle("ShowListings", T("Show what I offer"), T("Your current marketplace items."))}
					{Toggle("ShowCommunities", T("Show my other public communities"), T("Private communities are never shown."))}
				</div>
			</Section>
			<Section Title={T("Messages")}>
				<Field Label={T("Who can start a conversation with you")} Hint={Values.AllowMessages === "nobody" ? T("Conversations you already have continue. People can also write where you invite it, for example about something you sell.") : Values.AllowMessages === "everyone" ? T("Including people outside your communities.") : T("Everyone else sends a request that you accept or decline.")}>
					<Select value={Values.AllowMessages} onChange={(Event) => Change({ AllowMessages: Event.target.value })}>
						<option value="neighbors">{T("People from my communities")}</option>
						<option value="everyone">{T("Everyone")}</option>
						<option value="nobody">{T("Nobody")}</option>
					</Select>
				</Field>
				<div className="mt-3">{Toggle("ShowReadStatus", T("Show when I have read a message"), T("Switch it off and you will not see it for others either."))}</div>
			</Section>
			<Section Title={T("Helping us improve")}>
				{Toggle("AnalyticsConsent", T("Link usage data to my account"), T("Off by default. We always count actions without names. With your consent we connect them to your account to see what helps people come back. Switching it off unlinks past data too."))}
			</Section>
		</>
	);
}

type Device = { Id: string; System: string | null; Browser: string | null; IsPhone: boolean; IsCurrent: boolean; UpdatedAt: Date };

export function DeviceList(Props: { Devices: Device[] }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	return (
		<>
			<ul className="-my-1 divide-y divide-line">
				{Props.Devices.map((Item) => (
					<li key={Item.Id} className="flex min-h-16 items-center gap-3 py-2.5">
						{Item.IsPhone ? <Smartphone className="size-5 shrink-0 text-muted" aria-hidden /> : <Monitor className="size-5 shrink-0 text-muted" aria-hidden />}
						<div className="min-w-0 flex-1">
							<p className="truncate font-medium">{[Item.Browser, Item.System].filter(Boolean).join(", ") || T("Unknown device")}</p>
							<p className="text-sm text-muted">{Item.IsCurrent ? T("This device") : <>{T("Last used")} <Ago Value={Item.UpdatedAt} Language={T.Language} /></>}</p>
						</div>
						{!Item.IsCurrent && <Button Kind="ghost" Size="sm" disabled={IsWorking} onClick={() => Run(() => SignOutDevice(Item.Id), { Success: T("Signed out") })}>{T("Sign out")}</Button>}
					</li>
				))}
			</ul>
			{Props.Devices.length > 1 && <Button className="mt-4" Icon={<LogOut />} IsLoading={IsWorking} onClick={() => Run(() => SignOutDevice(null), { Success: T("Signed out everywhere else") })}>{T("Sign out everywhere else")}</Button>}
		</>
	);
}

export function PasswordForm(Props: { HasPassword: boolean }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		const Form = new FormData(Event.currentTarget);
		const Outcome = await Run(() => SavePassword({ Password: Form.get("current")?.toString(), NewPassword: String(Form.get("password")) }), { IsInline: true, Success: T("Password saved. Other devices were signed out.") });
		if (Outcome.Ok) SetIsOpen(false);
	};
	return (
		<>
			<Button onClick={() => SetIsOpen(true)}>{Props.HasPassword ? T("Change password") : T("Set a password")}</Button>
			<Dialog Size="sm" IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={Props.HasPassword ? T("Change password") : T("Set a password")}>
				<form method="post" onSubmit={Submit} className="space-y-4">
					{Props.HasPassword && <Field Label={T("Current password")} Error={ErrorFor("Password")}><PasswordInput Name="current" /></Field>}
					<Field Label={T("New password")} Hint={T("At least 10 characters. A few random words work well.")} Error={ErrorFor("NewPassword")}><PasswordInput Name="password" IsNew /></Field>
					{Failure && !Failure.Field && <Notice Tone="danger">{Failure.Error}</Notice>}
					<Button type="submit" Kind="primary" className="w-full" IsLoading={IsWorking}>{T("Save new password")}</Button>
				</form>
			</Dialog>
		</>
	);
}

export function EmailForm(Props: { Email: string; IsVerified: boolean; HasPassword: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [IsOpen, SetIsOpen] = useState(false);
	const [Pending, SetPending] = useState<string | null>(null);
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		const Form = new FormData(Event.currentTarget);
		const Outcome = await Run(() => RequestEmailChange({ Email: String(Form.get("email")), Password: Form.get("current")?.toString() }), { IsInline: true });
		if (!Outcome.Ok) return;
		SetPending(Outcome.Data.Email);
		SetIsOpen(false);
	};
	const Resend = async () => {
		const { error } = await AuthClient.sendVerificationEmail({ email: Props.Email, callbackURL: "/verify?done=1" });
		if (error) ShowToast(error.status === 429 ? T("You are doing that a lot. Wait a little and try again.") : T("Something went wrong on our side. Try again in a moment."), { Kind: "error" });
		else ShowToast(T("Sent. Check your inbox."));
	};
	return (
		<>
			<p className="flex flex-wrap items-center gap-2"><span className="wrap-anywhere">{Props.Email}</span>{Props.IsVerified ? <Badge Tone="brand">{T("Confirmed")}</Badge> : <Badge Tone="amber">{T("Not confirmed")}</Badge>}</p>
			{Pending && <Notice Tone="brand" className="mt-3">{T("We sent a link to {email}. Your email changes when you open it.", { email: Pending })}</Notice>}
			<div className="mt-3 flex flex-wrap gap-2">
				{!Props.IsVerified && <Button Kind="primary" onClick={Resend}>{T("Send the link again")}</Button>}
				<Button onClick={() => SetIsOpen(true)}>{T("Change email")}</Button>
			</div>
			<Dialog Size="sm" IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Change email")} Description={T("Your old address stays in use until you confirm the new one.")}>
				<form method="post" onSubmit={Submit} className="space-y-4">
					<Field Label={T("New email")} Error={ErrorFor("Email")}><Input name="email" type="email" autoComplete="email" required maxLength={254} /></Field>
					{Props.HasPassword && <Field Label={T("Current password")} Error={ErrorFor("Password")}><PasswordInput Name="current" /></Field>}
					{Failure && !Failure.Field && <Notice Tone="danger">{Failure.Error}</Notice>}
					<Button type="submit" Kind="primary" className="w-full" IsLoading={IsWorking}>{T("Send the link")}</Button>
				</form>
			</Dialog>
		</>
	);
}

export function Connections(Props: { Items: { Provider: "google" | "apple"; Id: string | null; IsAvailable: boolean }[]; HasPassword: boolean }) {
	const T = useT();
	const ShowToast = useToast();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [Leaving, SetLeaving] = useState<string | null>(null);
	const Names = { google: "Google", apple: "Apple" };
	const Connect = async (provider: "google" | "apple") => {
		const { error } = await AuthClient.linkSocial({ provider, callbackURL: "/settings/security" });
		if (error) ShowToast(T("That sign-in did not finish. Try again or use your email."), { Kind: "error" });
	};
	return (
		<>
			<ul className="-my-1 divide-y divide-line">
				{Props.Items.map((Item) => (
					<li key={Item.Provider} className="flex min-h-14 items-center gap-3 py-2">
						<span className="flex-1"><span className="font-medium">{Names[Item.Provider]}</span><span className="block text-sm text-muted">{Item.Id ? T("Connected") : Item.IsAvailable ? T("Not connected") : T("Not available on this server")}</span></span>
						{Item.Id ? <Button Size="sm" onClick={() => SetLeaving(Item.Id)}>{T("Disconnect")}</Button> : Item.IsAvailable && <Button Size="sm" onClick={() => Connect(Item.Provider)}>{T("Connect")}</Button>}
					</li>
				))}
			</ul>
			<Dialog Size="sm" IsOpen={Leaving !== null} OnClose={() => SetLeaving(null)} Title={T("Disconnect this account?")} Description={T("You will no longer be able to sign in with it.")}>
				<form method="post" className="space-y-4" onSubmit={async (Event) => {
					Event.preventDefault();
					const Password = new FormData(Event.currentTarget).get("current")?.toString();
					if ((await Run(() => Disconnect(Leaving!, Password), { IsInline: true, Success: T("Disconnected") })).Ok) SetLeaving(null);
				}}>
					{Props.HasPassword && <Field Label={T("Current password")} Error={ErrorFor("Password")}><PasswordInput Name="current" /></Field>}
					{Failure && !Failure.Field && <Notice Tone="danger">{Failure.Error}</Notice>}
					<Button type="submit" Kind="danger" className="w-full" IsLoading={IsWorking}>{T("Disconnect")}</Button>
				</form>
			</Dialog>
		</>
	);
}

export function IgnoredList(Props: { Kind: "block" | "mute"; People: { Id: string; Name: string; Image: string | null; ConversationId?: string | null }[]; EmptyText: string }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	if (Props.People.length === 0) return <p className="text-muted">{Props.EmptyText}</p>;
	return (
		<ul className="-my-1 divide-y divide-line">
			{Props.People.map((Person) => (
				<li key={Person.Id} className="flex min-h-14 items-center gap-3 py-2">
					<Avatar Name={Person.Name} Image={Props.Kind === "mute" ? Person.Image : null} Size="sm" />
					<Link href={`/u/${Person.Id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{Person.Name}</Link>
					{Person.ConversationId && <LinkButton Size="sm" Kind="ghost" href={`/settings/blocked/${Person.Id}`} aria-label={T("See messages from {name}", { name: Person.Name })}>{T("See messages")}</LinkButton>}
					<Button Size="sm" disabled={IsWorking} aria-label={Props.Kind === "block" ? T("Unblock {name}", { name: Person.Name }) : T("Unmute {name}", { name: Person.Name })} onClick={() => Run(() => Relate(Person.Id, Props.Kind, false), { Success: Props.Kind === "block" ? T("Unblocked") : T("Unmuted") })}>{Props.Kind === "block" ? T("Unblock") : T("Unmute")}</Button>
				</li>
			))}
		</ul>
	);
}

export function ExportButton() {
	const T = useT();
	const { Run, IsWorking } = useAction();
	return (
		<Button Icon={<Download />} IsLoading={IsWorking} onClick={() => Run(async () => {
			const Response = await fetch("/settings/data/export");
			if (!Response.ok) return (await Response.json()) as { Ok: false; Error: string; Code: string };
			const Url = URL.createObjectURL(await Response.blob());
			const Anchor = Object.assign(document.createElement("a"), { href: Url, download: `neighborly-${new Date().toISOString().slice(0, 10)}.json` });
			Anchor.click();
			setTimeout(() => URL.revokeObjectURL(Url), 60_000);
			return { Ok: true, Data: null };
		}, { Success: T("Your data was downloaded") })}>{T("Download my data")}</Button>
	);
}

export function DeleteForm(Props: { HasPassword: boolean }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		const Outcome = await Run(() => DeleteMyAccount(new FormData(Event.currentTarget).get("current")?.toString()), { IsInline: true });
		if (!Outcome.Ok) return;
		navigator.serviceWorker?.controller?.postMessage("clear");
		location.assign("/?deleted=1");
	};
	return (
		<form method="post" onSubmit={Submit} className="space-y-4">
			{Props.HasPassword ? <Field Label={T("Your password")} Error={ErrorFor("Password")} className="max-w-sm"><PasswordInput Name="current" /></Field> : <p className="text-muted">{T("You sign in without a password, so we ask you to have signed in within the last 15 minutes.")}</p>}
			{Failure && !Failure.Field && <Notice Tone="danger" Action={Props.HasPassword ? undefined : <Button Size="sm" onClick={() => SignOut()}>{T("Sign out")}</Button>}>{Failure.Error}</Notice>}
			<Button type="submit" Kind="danger" IsLoading={IsWorking}>{T("Delete my account forever")}</Button>
		</form>
	);
}

export function SupportForm(Props: { HasEmail: boolean; Topic?: string }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [IsSent, SetIsSent] = useState(false);
	const [Topic, SetTopic] = useState(Props.Topic && Props.Topic in SupportTopics ? Props.Topic : "");
	if (IsSent) return <Notice Tone="brand" Title={T("We got your message")} Action={<Button Size="sm" onClick={() => SetIsSent(false)}>{T("Write another")}</Button>}>{Props.HasEmail ? T("We reply by email. You will also find the reply on this page.") : T("We reply by email.")}</Notice>;
	return (
		<form method="post" className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Form = new FormData(Event.currentTarget);
			if ((await Run(() => SendTicket({ Email: Form.get("email")?.toString(), Topic, Body: String(Form.get("body")) }), { IsInline: true })).Ok) SetIsSent(true);
		}}>
			{!Props.HasEmail && <Field Label={T("Your email")} Hint={T("We use it only to reply.")} Error={ErrorFor("Email")}><Input name="email" type="email" autoComplete="email" required maxLength={254} /></Field>}
			<Field Label={T("What is it about?")} Error={ErrorFor("Topic")}>
				<Select value={Topic} required onChange={(Event) => SetTopic(Event.target.value)}>
					<option value="" disabled>{T("Choose a topic")}</option>
					{Object.entries(SupportTopics).map(([Key, Label]) => <option key={Key} value={Key}>{T(Label)}</option>)}
				</Select>
			</Field>
			<Field Label={T("Your message")} Hint={Topic === "billing" ? T("Name the community or business, and the date and amount on the invoice or bank statement. Never send card details.") : T("What did you try, and what happened? Never include your password.")} Error={ErrorFor("Body")}><Textarea name="body" required minLength={15} maxLength={5000} className="min-h-36" /></Field>
			{Failure && !Failure.Field && <Notice Tone="danger">{Failure.Error}</Notice>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Send message")}</Button>
		</form>
	);
}
