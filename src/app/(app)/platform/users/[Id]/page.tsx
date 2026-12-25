import { CircleAlert } from "lucide-react";
import Link from "next/link";

import { ActionLabel } from "@/features/moderation/labels";
import { RoleSelect, SuspendButton, UnsuspendButton } from "@/features/platform/forms";
import { OpenPlatform, OrNotFound } from "@/features/platform/guard";
import { Figures, Nothing } from "@/features/platform/parts";
import { Roles } from "@/lib/catalog";
import { GetUser } from "@/server/services/platform";
import { Avatar, BackLink, Badge, Notice } from "@/ui/display";
import { Ago, FormatDate } from "@/ui/time";

export default async function UserPage(Props: { params: Promise<{ Id: string }> }) {
	const { Viewer, T } = await OpenPlatform("support");
	const { Id } = await Props.params;
	const Person = await OrNotFound(GetUser(Viewer, decodeURIComponent(Id)));
	const Facts = [
		[T("Email"), <span key="email" className="break-all">{Person.Email} {!Person.EmailVerified && <Badge Tone="amber">{T("Unconfirmed")}</Badge>}</span>],
		[T("Joined"), FormatDate(Person.CreatedAt, T.Language, { dateStyle: "long" })],
		[T("Last seen"), Person.LastSeenAt ? <Ago key="seen" Value={Person.LastSeenAt} Language={T.Language} /> : T("Never")],
		[T("Signs in with"), Person.Providers.map((Item) => ({ credential: T("Password"), google: "Google", apple: "Apple" })[Item] ?? Item).join(", ") || "–"],
		[T("Language"), Person.Language === "sk" ? "Slovenčina" : "English"],
		[T("Account ID"), <code key="id" className="font-mono text-sm break-all">{Person.Id}</code>],
	] as const;
	return (
		<div>
			<BackLink Href="/platform/users" Label={T("Users")} />
			<header className="mb-6 flex flex-wrap items-center gap-4">
				<Avatar Name={Person.Name} Image={Person.Image} Size="lg" />
				<div className="min-w-0 flex-1"><h1 className="text-2xl break-words">{Person.Name}</h1><Link href={`/u/${Person.Id}`} className="text-sm text-muted underline underline-offset-2">{T("Open the public profile")}</Link></div>
				{Person.CanSuspend && (Person.SuspendedUntil ? <UnsuspendButton UserId={Person.Id} Name={Person.Name} /> : <SuspendButton UserId={Person.Id} Name={Person.Name} />)}
			</header>
			{Person.SuspendedUntil && <Notice Tone="danger" Icon={<CircleAlert aria-hidden />} Title={T("Suspended until {date}", { date: FormatDate(Person.SuspendedUntil, T.Language, { dateStyle: "long" }) })} className="mb-6">{Person.SuspendedReason}</Notice>}
			<dl className="mb-8 grid gap-x-10 sm:grid-cols-2">
				{Facts.map(([Label, Value]) => <div key={Label} className="flex justify-between gap-6 border-b border-line py-2.5"><dt className="shrink-0 text-muted">{Label}</dt><dd className="text-right">{Value}</dd></div>)}
			</dl>
			{Person.CanChangeRole && (
				<div className="mb-8 flex flex-wrap items-center justify-between gap-3">
					<div><h2 className="font-semibold">{T("Platform role")}</h2><p className="text-sm text-muted">{T("Gives access to this administration, not to communities.")}</p></div>
					<RoleSelect UserId={Person.Id} Name={Person.Name} Role={Person.Role} />
				</div>
			)}
			<Figures className="mb-8" Items={[
				{ Label: T("Posts and comments"), Value: `${Person.Counts.Posts} + ${Person.Counts.Comments}` },
				{ Label: T("Listings"), Value: String(Person.Counts.Listings) },
				{ Label: T("Reported by others"), Value: String(Person.Counts.Reported), Note: T("blocked by {n}", { n: Person.Counts.Blocked }) },
				{ Label: T("Reports sent"), Value: String(Person.Counts.Reports) },
			]} />
			<div className="grid gap-10 lg:grid-cols-2">
				<section aria-labelledby="history">
					<h2 id="history" className="mb-2 text-lg">{T("Moderation history")}</h2>
					{Person.Actions.length === 0 ? <Nothing>{T("No decisions about this person.")}</Nothing> : (
						<ul className="divide-y divide-line border-y border-line">
							{Person.Actions.map((Item) => (
								<li key={Item.Id} className="py-3">
									<p className="flex flex-wrap items-center gap-2"><span className="font-medium">{ActionLabel(T, Item.Kind)}</span>{Item.ReversedAt && <Badge>{T("Reversed")}</Badge>}<span className="ml-auto text-sm text-muted">{FormatDate(Item.CreatedAt, T.Language)}</span></p>
									<p className="text-sm break-words">{Item.Reason}</p>
									<p className="text-sm text-muted">{Item.Community ?? T("Neighborly team")}{Item.ExpiresAt && ` · ${T("until {date}", { date: FormatDate(Item.ExpiresAt, T.Language) })}`}</p>
								</li>
							))}
						</ul>
					)}
				</section>
				<section aria-labelledby="seats">
					<h2 id="seats" className="mb-2 text-lg">{T("Communities")}</h2>
					{Person.Communities.length === 0 ? <Nothing>{T("Not a member anywhere.")}</Nothing> : (
						<ul className="divide-y divide-line border-y border-line">
							{Person.Communities.map((Item) => (
								<li key={Item.Id} className="flex items-center justify-between gap-3 py-2.5"><span className="truncate">{Item.Name}</span><span className="shrink-0 text-sm text-muted">{Item.Status === "active" ? T(Roles[Item.Role]) : Item.Status === "banned" ? T("Banned") : T("Waiting to join")}</span></li>
							))}
						</ul>
					)}
				</section>
			</div>
		</div>
	);
}
