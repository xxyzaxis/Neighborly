import "server-only";

import { Db, Tables, type Executor } from "./db";

export async function Audit(ActorId: string | null, Action: string, Details: { CommunityId?: string | null; TargetType?: string; TargetId?: string; Data?: Record<string, unknown> } = {}, Connection: Executor = Db) {
	await Connection.insert(Tables.AuditLogs).values({ ActorId, Action, ...Details });
}

export async function Track(Kind: string, Actor: { Id: string; AnalyticsConsent: boolean }, CommunityId: string | null, Meaningful = false) {
	await Db.insert(Tables.AnalyticsEvents).values({ Kind, CommunityId, Meaningful, UserId: Actor.AnalyticsConsent ? Actor.Id : null });
}
