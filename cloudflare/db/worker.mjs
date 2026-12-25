import { deflateRawSync, inflateRawSync } from "node:zlib";

import { DurableObject, RpcTarget } from "cloudflare:workers";

import { Engine, Image } from "./engine.mjs";
import { Refresh } from "./refresh.mjs";

const Awake = new Map();
const Hour = 3_600_000;
const Room = 30 * 1048576;
const Part = 1_500_000;
const Shape = "create table if not exists state (key text primary key, value text) without rowid; create table if not exists blocks (key integer primary key, data blob); create table if not exists pictures (key text, part integer, data blob, primary key (key, part)) without rowid;";
const Problem = (Code, Message) => ({ Fields: [], Rows: [], Command: "", Count: null, Error: { message: Message, code: Code, severity: "ERROR" } });

class Session extends RpcTarget {
	#Copy;
	#Tickets = new Set();

	constructor(Copy) {
		super();
		this.#Copy = Copy;
	}

	async Query(Text, Values, Ticket, IsNested) {
		return this.#Copy.Run(Text, Values, Ticket, IsNested);
	}

	async Acquire() {
		const Ticket = await this.#Copy.Acquire();
		this.#Tickets.add(Ticket);
		return Ticket;
	}

	async Release(Ticket) {
		this.#Tickets.delete(Ticket);
		await this.#Copy.Release(Ticket);
	}

	async LoadFile(Key) {
		return this.#Copy.LoadFile(Key);
	}

	async SaveFile(Key, Body) {
		return this.#Copy.SaveFile(Key, Body);
	}

	async RemoveFiles(Keys) {
		for (const Key of Keys) this.#Copy.Sql.exec("delete from pictures where key = ?", Key);
	}

	async Measure() {
		return { FreeBytes: this.#Copy.FreeBytes, TotalBytes: Room };
	}

	[Symbol.dispose]() {
		for (const Ticket of this.#Tickets) void this.#Copy.Release(Ticket);
		this.#Tickets.clear();
		this.#Copy.Leave();
	}
}

export class DemoCopy extends DurableObject {
	constructor(Context, Env) {
		super(Context, Env);
		this.Sql = Context.storage.sql;
		this.Sql.exec(Shape);
		this.Owner = null;
		this.Waiting = [];
		this.Visitors = 0;
		this.Base = { Read: 0, Written: 0 };
	}

	Read(Key) {
		const Row = this.Sql.exec("select value from state where key = ?", Key).toArray()[0];
		return Row ? JSON.parse(Row.value) : null;
	}

	Write(Key, Value) {
		this.Sql.exec("insert into state (key, value) values (?, ?) on conflict (key) do update set value = excluded.value", Key, JSON.stringify(Value));
	}

	get Store() {
		const Sql = this.Sql;
		const Count = (Cursor) => {
			const Rows = Cursor.toArray();
			this.Base.Read += Cursor.rowsRead;
			this.Base.Written += Cursor.rowsWritten;
			return Rows;
		};
		return {
			ReadKeys: () => Count(Sql.exec("select key from blocks")).map((Row) => Row.key),
			ReadBlock: (Key) => inflateRawSync(new Uint8Array(Count(Sql.exec("select data from blocks where key = ?", Key))[0].data)),
			WriteBlock: (Key, Data) => Count(Sql.exec("insert into blocks (key, data) values (?, ?) on conflict (key) do update set data = excluded.data", Key, deflateRawSync(Data, { level: 1 }))),
			DeleteBlock: (Key) => Count(Sql.exec("delete from blocks where key = ?", Key)),
			ReadMeta: () => this.Read("Files"),
			WriteMeta: (Value) => {
				this.Write("Files", Value);
				this.Base.Written++;
			},
		};
	}

	async Wake() {
		if (this.Broken) throw this.Broken;
		if (this.Core) return this.Core;
		this.Starting ??= (async () => {
			for (const [Other, Sleep] of Awake) if (Awake.size >= 2 && Other !== this) Sleep();
			const Started = Date.now();
			const Core = await Engine.Start(this.Store);
			this.StartedIn = Date.now() - Started;
			this.Core = Core;
			Awake.set(this, () => this.Sleep());
			return Core;
		})().finally(() => {
			this.Starting = null;
		});
		return this.Starting;
	}

	Sleep() {
		if (this.Owner || this.Waiting.length > 0) return;
		this.Core = null;
		Awake.delete(this);
	}

	async Create(Now = Date.now()) {
		if (this.Read("Version") === Image.Version) return true;
		if (this.Read("Files")) await this.Clear();
		await this.ctx.storage.setAlarm(Now + this.Life);
		const Core = await this.Wake();
		Refresh(Core, Image.BuiltAt, Now);
		Core.Settle();
		this.Write("Used", Now);
		this.Write("Version", Image.Version);
		return true;
	}

	async Clear() {
		this.Core = null;
		Awake.delete(this);
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.deleteAll();
		this.Sql.exec(Shape);
	}

	async Open() {
		if (this.Read("Version") !== Image.Version) return null;
		const Now = Date.now();
		if (Now - (this.Used ??= this.Read("Used")) > Hour) {
			this.Used = Now;
			this.Write("Used", Now);
		}
		this.Visitors++;
		return new Session(this);
	}

	Leave() {
		this.Visitors--;
	}

	get FreeBytes() {
		return Math.max(0, Room - this.Sql.databaseSize);
	}

	LoadFile(Key) {
		const Parts = this.Sql.exec("select data from pictures where key = ? order by part", Key).toArray().map((Row) => new Uint8Array(Row.data));
		if (Parts.length === 0) return null;
		const Whole = new Uint8Array(Parts.reduce((Total, Item) => Total + Item.length, 0));
		Parts.reduce((At, Item) => {
			Whole.set(Item, At);
			return At + Item.length;
		}, 0);
		return Whole;
	}

	SaveFile(Key, Body) {
		if (Body.length > this.FreeBytes) return false;
		for (let Number = 0; Number * Part < Body.length; Number++) this.Sql.exec("insert or replace into pictures (key, part, data) values (?, ?, ?)", Key, Number, Body.slice(Number * Part, (Number + 1) * Part));
		return true;
	}

	get Life() {
		return Number(this.env.COPY_HOURS ?? 24) * Hour;
	}

	async alarm() {
		const Until = (this.Read("Used") ?? 0) + this.Life;
		if (Date.now() < Until) {
			await this.ctx.storage.setAlarm(Until);
			return;
		}
		await this.Clear();
		await this.env.LIST.get(this.env.LIST.idFromName("all")).Remove(this.ctx.id.toString());
	}

	async Acquire() {
		if (this.Owner) await new Promise((Resolve) => this.Waiting.push(Resolve));
		const Ticket = crypto.randomUUID();
		this.Owner = Ticket;
		this.Guard();
		return Ticket;
	}

	Guard() {
		clearTimeout(this.Timer);
		this.Timer = setTimeout(() => void this.Release(this.Owner), 15_000);
	}

	async Release(Ticket) {
		if (!Ticket || this.Owner !== Ticket) return;
		clearTimeout(this.Timer);
		if (this.Core?.IsInTransaction) this.Core.Query("rollback");
		this.Core?.Settle();
		this.Owner = null;
		this.Next();
	}

	Next() {
		const Resolve = this.Waiting.shift();
		if (!Resolve) return;
		this.Owner = "reserved";
		Resolve();
	}

	async Run(Text, Values, Ticket, IsNested) {
		if (Ticket && this.Owner !== Ticket) return Problem("25P03", "terminating connection due to idle-in-transaction timeout");
		if (Ticket) {
			this.Guard();
			return this.Execute(await this.Wake(), Text, Values, IsNested);
		}
		if (!this.Owner && this.Waiting.length === 0) {
			const Core = this.Core ?? (await this.Wake());
			if (!this.Owner) return this.Execute(Core, Text, Values, false);
		}
		const Own = await this.Acquire();
		try {
			return this.Execute(await this.Wake(), Text, Values, false);
		} finally {
			await this.Release(Own);
		}
	}

	Execute(Core, Text, Values, IsNested) {
		try {
			if (!IsNested || !Core.IsInTransaction) {
				const Answer = Core.Query(Text, Values);
				Core.Settle();
				return Answer;
			}
			Core.Query("savepoint inner_query");
			const Answer = Core.Query(Text, Values);
			if (Answer.Error) Core.Query("rollback to savepoint inner_query");
			Core.Query("release savepoint inner_query");
			return Answer;
		} catch (Caught) {
			this.Core = null;
			Awake.delete(this);
			console.error("[database]", Caught);
			return Problem("XX000", "The database was restarted. Try again.");
		}
	}

	async Inspect() {
		return { Memory: this.Core?.MemoryBytes ?? 0, Counters: this.Core?.Files.Counters, Statements: this.Core?.Statements, Cached: this.Core?.Files.Cache.size, StartedIn: this.StartedIn, Rows: this.Base, Size: this.Sql.databaseSize, Blocks: this.Sql.exec("select count(*) as n from blocks").one().n, Awake: Awake.size, Visitors: this.Visitors, IsLocked: Boolean(this.Owner) };
	}

	async Abort() {
		this.ctx.abort("restart requested");
	}
}

export class CopyList extends DurableObject {
	constructor(Context, Env) {
		super(Context, Env);
		this.Sql = Context.storage.sql;
		this.Sql.exec("create table if not exists copies (id text primary key, created integer) without rowid");
		this.Recent = new Map();
	}

	async Admit(Address) {
		const Now = Date.now();
		if (this.Recent.size > 2000) this.Recent.clear();
		const Own = (this.Recent.get(Address) ?? []).filter((Moment) => Moment > Now - Hour);
		if (Own.length >= Number(this.env.COPIES_PER_VISITOR ?? 8)) return null;
		const Rows = this.Sql.exec("select id, created from copies").toArray();
		const Today = Rows.filter((Row) => Row.created > Now - 24 * Hour).length;
		if (Rows.length >= Number(this.env.MOST_COPIES ?? 300) || Today >= Number(this.env.COPIES_PER_DAY ?? 120)) return null;
		const Id = crypto.randomUUID().replaceAll("-", "");
		this.Sql.exec("insert into copies (id, created) values (?, ?)", this.env.COPIES.idFromName(Id).toString(), Now);
		this.Recent.set(Address, [...Own, Now]);
		return Id;
	}

	async Remove(Id) {
		this.Sql.exec("delete from copies where id = ?", Id);
	}

	async Count() {
		return this.Sql.exec("select count(*) as n from copies").one().n;
	}
}

export default { fetch: () => new Response(null, { status: 404 }) };
