import "server-only";

import { sql } from "drizzle-orm";

import { Db, Tables } from "./db";
import { LogError } from "./observability";
import { AdmitConfirmed } from "./services/admission";
import { CleanInbox, DeliverNotifications, SendEmails } from "./services/delivery";
import { SendDigests } from "./services/digest";
import { RemindIssues } from "./services/issues";
import { ExpireListings } from "./services/listings";
import { RemindLoans } from "./services/loans";
import { RemindAttendees } from "./services/events";
import { PublishDuePosts } from "./services/posts";
import { RunRetention } from "./services/retention";

export const Jobs: Record<string, () => Promise<number>> = {
	"due-posts": PublishDuePosts,
	"confirmed-members": () => AdmitConfirmed(),
	"event-reminders": RemindAttendees,
	"issue-reminders": () => RemindIssues(),
	"loan-reminders": RemindLoans,
	"listing-expiry": ExpireListings,
	notifications: DeliverNotifications,
	emails: SendEmails,
	digests: () => SendDigests(),
	retention: RunRetention,
	"inbox-cleanup": CleanInbox,
};

export async function RunJobs() {
	const Outcome: Record<string, number | "failed" | "busy"> = {};
	for (const [Name, Work] of Object.entries(Jobs)) {
		await Db.transaction(async (Lock) => {
			const Held = await Lock.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(hashtext(${`job:${Name}`})) as ok`);
			if (!Held.rows[0]!.ok) {
				Outcome[Name] = "busy";
				return;
			}
			const StartedAt = new Date();
			try {
				const Processed = await Work();
				Outcome[Name] = Processed;
				if (Processed > 0) await Db.insert(Tables.JobRuns).values({ Name, StartedAt, FinishedAt: new Date(), Processed });
			} catch (Caught) {
				Outcome[Name] = "failed";
				await LogError(`job:${Name}`, Caught);
				await Db.insert(Tables.JobRuns).values({ Name, StartedAt, FinishedAt: new Date(), Error: Caught instanceof Error ? Caught.message.slice(0, 300) : "unknown" });
			}
		});
	}
	await Db.delete(Tables.JobRuns).where(sql`${Tables.JobRuns.StartedAt} < now() - interval '30 days'`);
	return Outcome;
}

