"use client";

import { Eye, EyeOff, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";

import { Register } from "@/app/(auth)/actions";
import { useT } from "@/i18n/client";
import { AuthClient } from "@/lib/auth-client";
import type { Result } from "@/server/errors";
import { Button, LinkButton } from "@/ui/button";
import { Notice } from "@/ui/display";
import { Checkbox, Field, Input } from "@/ui/form";
import { useAction } from "@/ui/toast";

import { WithNext } from "./next";

type Socials = { Google: boolean; Apple: boolean };

function useAuthErrors() {
	const T = useT();
	return (Failure: { status: number; code?: string } | null): Result<null> => {
		if (!Failure) return { Ok: true, Data: null };
		const Text = Failure.status === 429 ? T("You are doing that a lot. Wait a little and try again.") : Failure.status === 401 ? T("The email or password is not right.") : Failure.code === "INVALID_TOKEN" ? T("This link has expired or was already used. Ask for a new one.") : Failure.code === "INVALID_EMAIL" ? T("Enter a valid email address.") : Failure.code === "PASSWORD_TOO_SHORT" ? T("Use at least 10 characters.") : T("Something went wrong on our side. Try again in a moment.");
		return { Ok: false, Error: Text, Code: Failure.code ?? "unknown" };
	};
}

export function PasswordInput(Props: { Name: string; IsNew?: boolean; Value?: string; OnChange?: (Value: string) => void }) {
	const T = useT();
	const [IsShown, SetIsShown] = useState(false);
	return (
		<div className="relative">
			<Input
				name={Props.Name}
				type={IsShown ? "text" : "password"}
				autoComplete={Props.IsNew ? "new-password" : "current-password"}
				{...(Props.IsNew ? { passwordrules: "minlength: 10; maxlength: 128;", minLength: 10 } : {})}
				maxLength={128}
				required
				spellCheck={false}
				autoCapitalize="none"
				value={Props.Value}
				onChange={Props.OnChange && ((Event) => Props.OnChange!(Event.target.value))}
				className="pr-11"
			/>
			<button type="button" aria-label={IsShown ? T("Hide password") : T("Show password")} aria-pressed={IsShown} onClick={() => SetIsShown(!IsShown)} className="absolute top-0 right-0 flex h-full w-11 items-center justify-center rounded-md text-muted hover:text-ink">
				{IsShown ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
			</button>
		</div>
	);
}

function SocialButtons(Props: { Socials: Socials; Next: string }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const Explain = useAuthErrors();
	if (!Props.Socials.Google && !Props.Socials.Apple) return null;
	const Start = (provider: "google" | "apple") => Run(async () => Explain((await AuthClient.signIn.social({ provider, callbackURL: Props.Next, newUserCallbackURL: WithNext("/onboarding", Props.Next), errorCallbackURL: WithNext("/login", Props.Next) })).error));
	return (
		<>
			<div className="grid gap-2">
				{Props.Socials.Google && <Button Size="lg" disabled={IsWorking} onClick={() => Start("google")} Icon={<svg viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5a5.7 5.7 0 0 1-2.4 3.8v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3a7.200 7.200 0 0 1-10.800-3.800H1.300v3.100A12 12 0 0 0 12 24Z" /><path fill="#FBBC05" d="M5.300 14.300a7.400 7.400 0 0 1 0-4.600V6.600H1.300a12 12 0 0 0 0 10.800l4-3.100Z" /><path fill="#EA4335" d="M12 4.800c1.800 0 3 .8 3.700 1.400l3.400-3.300A12 12 0 0 0 1.300 6.600l4 3.100A7.200 7.200 0 0 1 12 4.800Z" /></svg>}>{T("Continue with Google")}</Button>}
				{Props.Socials.Apple && <Button Size="lg" disabled={IsWorking} onClick={() => Start("apple")} Icon={<svg viewBox="0 0 24 24" aria-hidden fill="currentColor"><path d="M17 12.700c0-2.400 2-3.600 2.100-3.700a4.500 4.500 0 0 0-3.600-1.900c-1.500-.2-3 .9-3.700.9-.8 0-2-.9-3.200-.9a4.800 4.800 0 0 0-4 2.500c-1.700 3-.4 7.400 1.300 9.800.8 1.200 1.800 2.500 3 2.400 1.300 0 1.700-.8 3.200-.8s1.900.8 3.200.8c1.300 0 2.200-1.200 3-2.400 1-1.300 1.300-2.700 1.400-2.700-.1 0-2.700-1-2.700-4ZM14.700 5.500c.6-.8 1.100-2 1-3.100-1 0-2.200.7-2.900 1.500-.6.700-1.200 1.900-1 3 1.100.1 2.200-.6 2.900-1.400Z" /></svg>}>{T("Continue with Apple")}</Button>}
			</div>
			<div className="my-6 flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{T("or with email")}</div>
		</>
	);
}

function FormError(Props: { Text: string | null }) {
	return <div role="alert">{Props.Text && <Notice Tone="danger">{Props.Text}</Notice>}</div>;
}

export function LoginForm(Props: { Next: string; Socials: Socials; HasFailed: boolean; IsDemo: boolean }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Explain = useAuthErrors();
	const [Email, SetEmail] = useState("");
	const [Password, SetPassword] = useState("");
	const Submit = async (Event: FormEvent) => {
		Event.preventDefault();
		const Outcome = await Run(async () => Explain((await AuthClient.signIn.email({ email: Email.trim(), password: Password })).error), { IsInline: true });
		if (Outcome.Ok) location.assign(Props.Next);
	};
	return (
		<>
			{Props.HasFailed && <Notice Tone="danger" className="mb-5">{T("That sign-in did not finish. Try again or use your email.")}</Notice>}
			<SocialButtons Socials={Props.Socials} Next={Props.Next} />
			<form method="post" onSubmit={Submit} className="space-y-4">
				<Field Label={T("Email")}><Input name="email" type="email" inputMode="email" autoComplete="username" required maxLength={254} value={Email} onChange={(Event) => SetEmail(Event.target.value)} /></Field>
				<div>
					<Field Label={T("Password")}><PasswordInput Name="password" Value={Password} OnChange={SetPassword} /></Field>
					<Link href="/forgot" className="mt-1.5 inline-flex min-h-8 items-center text-sm font-medium text-brand-ink underline-offset-2 hover:underline pointer-coarse:min-h-11">{T("Forgot your password?")}</Link>
				</div>
				<FormError Text={Failure?.Error ?? null} />
				<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{T("Sign in")}</Button>
			</form>
			{Props.IsDemo && (
				<div className="mt-6 border-t border-line pt-4 text-sm text-muted">
					<p>{T("This is a demo with made-up people. Everything resets from time to time.")}</p>
					<div className="mt-2 flex flex-wrap gap-2">
						{[["martin", T("New resident")], ["lucia", T("Building administrator")], ["eva", T("Business owner")]].map(([Key, Label]) => (
							<Button key={Key} Size="sm" onClick={() => { SetEmail(`${Key}@demo.neighborly.test`); SetPassword("neighborly-demo"); }}>{Label}</Button>
						))}
					</div>
				</div>
			)}
		</>
	);
}

export function RegisterForm(Props: { Next: string; Goal: string | null; IsDemo: boolean; Socials: Socials; Invited: { Name: string; NeedsApproval: boolean } | null }) {
	const T = useT();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [Done, SetDone] = useState<{ Email: string; DemoLink: string | null } | null>(null);
	const [Draft, SetDraft] = useState<{ Name: string; Email: string } | null>(null);
	const [Password, SetPassword] = useState("");
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		const Values = new FormData(Event.currentTarget);
		const Typed = { Name: String(Values.get("name")), Email: String(Values.get("email")) };
		SetDraft(Typed);
		const Outcome = await Run(() => Register({ ...Typed, Password, IsAdult: Values.has("adult"), HasAccepted: Values.has("terms"), Next: Props.Next }), { IsInline: true });
		if (!Outcome.Ok) return;
		SetDone(Outcome.Data);
		scrollTo(0, 0);
	};
	if (Done) {
		return (
			<div role="status">
				<MailCheck className="size-8 text-brand" aria-hidden />
				<h1 className="mt-4 text-3xl">{T("Check your email")}</h1>
				<p className="mt-2 text-muted">{T("We sent a message to {email}. Open the link in it to continue. It works for one hour.", { email: Done.Email })}</p>
				{Done.DemoLink ? (
					<Notice Tone="amber" className="mt-6" Title={T("This demo does not send email")}>
						<p>{T("Open the link here instead.")}</p>
						<LinkButton href={Done.DemoLink} prefetch={false} Kind="primary" className="mt-3">{T("Confirm email")}</LinkButton>
					</Notice>
				) : (
					<>
						<p className="mt-4 text-sm text-muted">{T("Nothing there after a few minutes? Look in the spam folder, or send it again.")}</p>
						<ResendButton Email={Done.Email} Next={Props.Next} />
					</>
				)}
				<p className="mt-8 border-t border-line pt-4 text-sm text-muted"><button type="button" onClick={() => SetDone(null)} className="min-h-8 font-medium text-brand-ink underline-offset-2 hover:underline">{T("Use a different email")}</button></p>
			</div>
		);
	}
	const Legal = (Label: string, Href: string) => <a href={Href} target="_blank" className="font-medium text-brand-ink underline underline-offset-2">{Label}</a>;
	const General = Failure && !["Name", "Email", "Password", "IsAdult", "HasAccepted"].includes(Failure.Field ?? "") ? Failure.Error : null;
	return (
		<>
			<h1 className="text-3xl">{T("Create an account")}</h1>
			<p className="mt-2 mb-7 text-muted">{T("Already have one?")} <Link href={WithNext("/login", Props.Next)} className="font-medium text-brand-ink underline underline-offset-2">{T("Sign in")}</Link></p>
			{Props.IsDemo && <Notice Tone="amber" className="mb-5">{T("Demo version. Do not enter real details, everything is erased from time to time.")}</Notice>}
			{Props.Goal && <Notice Tone="brand" className="mb-5">{Props.Goal}</Notice>}
			{!Props.Invited && !Props.Goal && <p className="mb-5 text-muted">{T("Have a code from a poster?")} <Link href="/join" className="font-medium text-brand-ink underline underline-offset-2">{T("Enter it here")}</Link></p>}
			{Props.Invited && <Notice Tone="brand" className="mb-5" Title={T("You are joining {name}", { name: Props.Invited.Name })}>{T("We keep your invitation. You join as soon as your email is confirmed.")}</Notice>}
			<SocialButtons Socials={Props.Socials} Next={Props.Next} />
			<form method="post" onSubmit={Submit} className="space-y-4">
				<Field Label={T("Your name")} Hint={T("The name your neighbors know you by.")} Error={ErrorFor("Name")}><Input name="name" autoComplete="name" required maxLength={60} defaultValue={Draft?.Name} /></Field>
				<Field Label={T("Email")} Hint={T("Never shown to other people.")} Error={ErrorFor("Email")}><Input name="email" type="email" inputMode="email" autoComplete="username" required maxLength={254} defaultValue={Draft?.Email} autoFocus={Draft !== null} onFocus={(Event) => Draft && Event.target.select()} /></Field>
				<Field Label={T("Password")} Hint={T("At least 10 characters. A few random words work well.")} Error={ErrorFor("Password")}><PasswordInput Name="password" IsNew Value={Password} OnChange={SetPassword} /></Field>
				<div className="space-y-1 pt-1">
					<Checkbox name="adult" required defaultChecked={Draft !== null} aria-invalid={Boolean(ErrorFor("IsAdult"))} Label={T("I am 18 or older")} />
					<Checkbox name="terms" required defaultChecked={Draft !== null} aria-invalid={Boolean(ErrorFor("HasAccepted"))} Label={<TermsLabel Links={[Legal(T("terms"), "/terms"), Legal(T("community guidelines"), "/guidelines")]} />} />
				</div>
				<p className="text-sm text-muted">{T("How we handle your data is in the")} {Legal(T("privacy policy"), "/privacy")}.</p>
				<FormError Text={General ?? ErrorFor("IsAdult") ?? ErrorFor("HasAccepted")} />
				<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{T("Create account")}</Button>
			</form>
		</>
	);
}

export function TermsLabel(Props: { Links: ReactNode[] }) {
	const T = useT();
	return <>{T("I accept the {terms} and {guidelines}").split(/(\{\w+\})/).map((Part, Position) => <span key={Position}>{Part === "{terms}" ? Props.Links[0] : Part === "{guidelines}" ? Props.Links[1] : Part}</span>)}</>;
}

export function ResendButton(Props: { Email: string; Next: string; Kind?: "primary" | "secondary" }) {
	const T = useT();
	const { Run, IsWorking } = useAction();
	const Explain = useAuthErrors();
	const Callback = WithNext("/verify", Props.Next);
	return <Button className="mt-3" Kind={Props.Kind} IsLoading={IsWorking} onClick={() => Run(async () => Explain((await AuthClient.sendVerificationEmail({ email: Props.Email, callbackURL: `${Callback}${Callback.includes("?") ? "&" : "?"}done=1` })).error), { Success: T("Sent. Check your inbox.") })}>{T("Send the link again")}</Button>;
}

export function ResendForm(Props: { Next: string }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Explain = useAuthErrors();
	const [IsSent, SetIsSent] = useState(false);
	const Callback = WithNext("/verify", Props.Next);
	if (IsSent) return <Notice Tone="brand" Icon={<MailCheck />}>{T("If that address is waiting to be confirmed, a new link is on its way.")}</Notice>;
	return (
		<form method="post" className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Email = String(new FormData(Event.currentTarget).get("email")).trim();
			const Outcome = await Run(async () => Explain((await AuthClient.sendVerificationEmail({ email: Email, callbackURL: `${Callback}${Callback.includes("?") ? "&" : "?"}done=1` })).error), { IsInline: true });
			if (Outcome.Ok) SetIsSent(true);
		}}>
			<Field Label={T("Email")}><Input name="email" type="email" inputMode="email" autoComplete="username" required maxLength={254} /></Field>
			<FormError Text={Failure?.Error ?? null} />
			<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{T("Send the link again")}</Button>
		</form>
	);
}

export function ForgotForm() {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Explain = useAuthErrors();
	const [Sent, SetSent] = useState<string | null>(null);
	if (Sent) {
		return (
			<div role="status">
				<Notice Tone="brand" Icon={<MailCheck />} Title={T("Check your email")}>{T("If {email} has an account, a link to choose a new password is on its way. It works for one hour.", { email: Sent })}</Notice>
				<Button className="mt-4" onClick={() => SetSent(null)}>{T("Try another email")}</Button>
			</div>
		);
	}
	return (
		<form method="post" className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Email = String(new FormData(Event.currentTarget).get("email")).trim();
			const Outcome = await Run(async () => Explain((await AuthClient.requestPasswordReset({ email: Email, redirectTo: "/reset" })).error), { IsInline: true });
			if (Outcome.Ok) SetSent(Email);
		}}>
			<Field Label={T("Email")}><Input name="email" type="email" inputMode="email" autoComplete="username" required maxLength={254} /></Field>
			<FormError Text={Failure?.Error ?? null} />
			<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{T("Send the link")}</Button>
		</form>
	);
}

export function ResetForm(Props: { Token: string }) {
	const T = useT();
	const { Run, IsWorking, Failure } = useAction();
	const Explain = useAuthErrors();
	return (
		<form method="post" className="space-y-4" onSubmit={async (Event) => {
			Event.preventDefault();
			const Password = String(new FormData(Event.currentTarget).get("password"));
			const Outcome = await Run(async () => Explain((await AuthClient.resetPassword({ newPassword: Password, token: Props.Token })).error), { IsInline: true });
			if (Outcome.Ok) location.assign("/login?reset=1");
		}}>
			<Field Label={T("New password")} Hint={T("At least 10 characters. A few random words work well.")}><PasswordInput Name="password" IsNew /></Field>
			<FormError Text={Failure?.Error ?? null} />
			<Button type="submit" Kind="primary" Size="lg" className="w-full" IsLoading={IsWorking}>{T("Save new password")}</Button>
		</form>
	);
}
