import "server-only";

import { isNull } from "drizzle-orm";

import { Db, Tables } from "./db";
import { LogError } from "./observability";
import { RemindAttendees } from "./services/events";
import { RemindIssues } from "./services/issues";
import { ExpireListings } from "./services/listings";
import { RemindLoans } from "./services/loans";
import { PublishDuePosts } from "./services/posts";

export const Jobs: Record<string, () => Promise<number>> = {
	"due-posts": PublishDuePosts,
	"event-reminders": RemindAttendees,
	"issue-reminders": () => RemindIssues(),
	"loan-reminders": RemindLoans,
	"listing-expiry": ExpireListings,
	notifications: async () => (await Db.update(Tables.Notifications).set({ DeliveredAt: new Date() }).where(isNull(Tables.Notifications.DeliveredAt))).rowCount ?? 0,
};

export async function RunJobs() {
	const Outcome: Record<string, number | "failed"> = {};
	for (const [Name, Work] of Object.entries(Jobs)) {
		const StartedAt = new Date();
		try {
			const Processed = await Work();
			Outcome[Name] = Processed;
			if (Processed > 0) await Db.insert(Tables.JobRuns).values({ Name, StartedAt, FinishedAt: new Date(), Processed });
		} catch (Caught) {
			Outcome[Name] = "failed";
			await LogError(`job:${Name}`, Caught);
		}
	}
	return Outcome;
}
