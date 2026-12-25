import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import Result from "pg/lib/result";
import { prepareValue } from "pg/lib/utils";

import * as Tables from "./schema";
import { CurrentSession, type Answer, type Session } from "./scope";

type Config = { text: string; rowMode?: "array"; types?: unknown };
type Running = { Client: DemoClient; Work: Transaction };
const Transactions = new AsyncLocalStorage<Running>();

function Current() {
	const Found = Transactions.getStore();
	return Found && !Found.Client.IsReleased ? Found : null;
}

function Shape(Query: Config, Given: Answer) {
	if (Given.Error) throw Object.assign(new Error(Given.Error.message), Given.Error);
	const Outcome = new Result(Query.rowMode, Query.types);
	Outcome.addFields(Given.Fields.map(([name, dataTypeID]) => ({ name, dataTypeID, format: "text" })));
	for (const Row of Given.Rows) Outcome.addRow(Outcome.parseRow(Row));
	Outcome.command = Given.Command;
	Outcome.rowCount = Given.Count;
	return Outcome;
}

const Prepare = (Values: unknown[] = []) => Values.map((Value) => prepareValue(Value) as string | null);

class DemoClient {
	IsReleased = false;

	constructor(private Session: Session, private Ticket: string) {}

	async query(Query: Config, Values?: unknown[], IsNested = false) {
		return Shape(Query, await this.Session.Query(Query.text, Prepare(Values), this.Ticket, IsNested));
	}

	release() {
		this.IsReleased = true;
		void this.Session.Release(this.Ticket).catch(() => null);
	}
}

class DemoPool {
	async query(Query: Config, Values?: unknown[]) {
		const Inside = Current();
		if (Inside) return Inside.Client.query(Query, Values, true);
		return Shape(Query, await CurrentSession().Query(Query.text, Prepare(Values), null, false));
	}

	async connect() {
		const Session = CurrentSession();
		return new DemoClient(Session, await Session.Acquire());
	}
}
Object.defineProperty(DemoPool, "name", { value: "DemoPool" });

const Base = drizzle(new DemoPool() as unknown as Pool, { schema: Tables, casing: "snake_case" });
const Begin = Base.transaction.bind(Base);
Base.transaction = ((Work: (Connection: Transaction) => Promise<unknown>, Options?: Parameters<typeof Begin>[1]) => {
	const Inside = Current();
	if (Inside) return Inside.Work.transaction((Connection) => Transactions.run({ Client: Inside.Client, Work: Connection }, () => Work(Connection)));
	return Begin((Connection) => {
		const { client: Client } = (Connection as unknown as { session: { client: DemoClient } }).session;
		return Transactions.run({ Client, Work: Connection }, () => Work(Connection));
	}, Options);
}) as typeof Base.transaction;

export const Db = Base;
export type Transaction = Parameters<Parameters<typeof Base.transaction>[0]>[0];
export type Executor = typeof Db | Transaction;
export { Tables };
