import { CircleAlert, CircleCheck } from "lucide-react";

import { OpenPlatform } from "@/features/platform/guard";
import { Bytes, Nothing, Table } from "@/features/platform/parts";
import { GetHealth } from "@/server/services/platform";
import { Badge, PageHeader } from "@/ui/display";
import { Ago } from "@/ui/time";

export default async function HealthPage() {
	const { Viewer, T } = await OpenPlatform("support");
	const Health = await GetHealth(Viewer);
	const IsOld = (Value: Date | null, Minutes: number) => Value !== null && Value.getTime() < Date.now() - Minutes * 60_000;
	const Checks = [
		{ Name: T("Database"), IsGood: Health.Database.Ms < 250 && Health.Database.Connections < Health.Database.Ceiling * 0.8, Text: T("{ms} ms, {size}, {used} of {all} connections", { ms: Health.Database.Ms.toLocaleString(T.Language), size: Bytes(Health.Database.Bytes, T.Language), used: Health.Database.Connections, all: Health.Database.Ceiling }) },
		{ Name: T("File storage"), IsGood: Health.Storage !== null && Health.Storage.FreeBytes / Health.Storage.TotalBytes > 0.1, Text: Health.Storage ? T("{used} in {n} files, {free} free", { used: Bytes(Health.Storage.Bytes, T.Language), n: Health.Storage.Files.toLocaleString(T.Language), free: Bytes(Health.Storage.FreeBytes, T.Language) }) : T("The folder cannot be written") },
		{ Name: T("Email"), IsGood: Health.Services.Email && !IsOld(Health.Email.Oldest, 15), Text: Health.Services.Email ? T("{waiting} waiting, {stuck} failing, {sent} sent in 24 hours", { waiting: Health.Email.Waiting, stuck: Health.Email.Stuck, sent: Health.Email.Sent }) : T("No mail server is set. {n} emails are kept and not sent.", { n: Health.Email.Waiting }) },
		{ Name: T("Notification delivery"), IsGood: !IsOld(Health.Delivery.Oldest, 15), Text: Health.Delivery.Waiting === 0 ? T("Nothing waiting") : T("{n} waiting", { n: Health.Delivery.Waiting }) },
		{ Name: T("Errors in 24 hours"), IsGood: Health.Errors.every((Item) => Item.Day === 0), Text: Health.Errors.reduce((Sum, Item) => Sum + Item.Day, 0).toLocaleString(T.Language) },
	];
	const Services = [[T("Email"), Health.Services.Email], [T("Payments"), Health.Services.Payments], [T("Push notifications"), Health.Services.Push], [T("Google sign-in"), Health.Services.Google], [T("Apple sign-in"), Health.Services.Apple], [T("Writing help and translation"), Health.Services.Intelligence]] as const;
	return (
		<div>
			<PageHeader Title={T("Health")} />
			<ul className="mb-9 divide-y divide-line border-y border-line">
				{Checks.map((Check) => (
					<li key={Check.Name} className="flex items-start gap-3 py-3">
						{Check.IsGood ? <CircleCheck className="mt-0.5 size-[18px] shrink-0 text-brand" role="img" aria-label={T("Fine")} /> : <CircleAlert className="mt-0.5 size-[18px] shrink-0 text-danger" role="img" aria-label={T("Needs attention")} />}
						<div className="min-w-0 flex-1 sm:flex sm:justify-between sm:gap-6"><p className="font-medium">{Check.Name}</p><p className="text-muted">{Check.Text}</p></div>
					</li>
				))}
			</ul>
			<div className="grid gap-x-10 gap-y-9 lg:grid-cols-2">
				<section aria-labelledby="jobs">
					<h2 id="jobs" className="text-lg">{T("Background jobs")}</h2>
					<p className="mb-2 text-sm text-muted">{T("Runs that found nothing to do are not recorded.")}</p>
					{Health.Jobs.length === 0 ? <Nothing>{T("No jobs are registered.")}</Nothing> : (
						<ul className="divide-y divide-line border-y border-line">
							{Health.Jobs.map((Job) => (
								<li key={Job.Name} className="py-2.5 text-sm"><p className="flex items-center justify-between gap-3"><span className="font-mono text-xs">{Job.Name}</span>{Job.Error ? <Badge Tone="danger">{T("Failed")}</Badge> : <span className="text-muted">{Job.LastAt ? <><Ago Value={Job.LastAt} Language={T.Language} /> · {Job.Processed.toLocaleString(T.Language)}</> : T("No work yet")}</span>}</p>{Job.Error && <p className="mt-1 break-words text-danger">{Job.Error}</p>}</li>
							))}
						</ul>
					)}
				</section>
				<section aria-labelledby="services">
					<h2 id="services" className="text-lg">{T("Outside services")}</h2>
					<p className="mb-2 text-sm text-muted">{T("Whether keys are set on this server.")}</p>
					<ul className="divide-y divide-line border-y border-line">
						{Services.map(([Name, IsSet]) => <li key={Name} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span>{Name}</span><span className={IsSet ? "text-brand-ink" : "text-muted"}>{IsSet ? T("Connected") : T("Not set up")}</span></li>)}
					</ul>
				</section>
			</div>
			<section aria-labelledby="errors" className="mt-9">
				<h2 id="errors" className="mb-1 text-lg">{T("Errors in 7 days")}</h2>
				{Health.Errors.length === 0 ? <Nothing>{T("No errors.")}</Nothing> : (
					<Table Label={T("Errors in 7 days")} Head={[{ Label: T("Error") }, { Label: T("Times"), className: "text-right" }, { Label: T("Last"), className: "hidden sm:table-cell" }]}>
						{Health.Errors.map((Item) => <tr key={`${Item.Source}${Item.Message}`}><td className="w-full max-w-0"><span className="line-clamp-2 font-mono text-xs break-words">{Item.Message}</span><span className="block truncate text-muted">{Item.Source}{Item.Path && ` · ${Item.Path}`}</span></td><td className="text-right tabular-nums">{Item.Total}</td><td className="hidden whitespace-nowrap text-muted sm:table-cell"><Ago Value={Item.Last} Language={T.Language} /></td></tr>)}
					</Table>
				)}
			</section>
		</div>
	);
}
