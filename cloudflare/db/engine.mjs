import { inflateRawSync } from "node:zlib";

import { PGlite, protocol } from "@electric-sql/pglite";
import { Calls, ImageData, ImageText, Postgres, Sides, Support } from "neighborly:modules";

import { BlockFiles, BlockSize } from "./files.mjs";

const Manifest = JSON.parse(ImageText);
const Offsets = new Uint32Array(Manifest.Chunks.length);
Manifest.Chunks.reduce((Total, Size, Position) => {
	Offsets[Position] = Total;
	return Total + Size;
}, 0);
export const Image = {
	Version: Manifest.Version,
	BuiltAt: Manifest.BuiltAt,
	Files: Manifest.Files,
	ReadChunk: (Position) => (Manifest.Chunks[Position] === 0 ? null : inflateRawSync(new Uint8Array(ImageData, Offsets[Position], Manifest.Chunks[Position]), { maxOutputLength: BlockSize })),
};

class PreparedFiles extends BlockFiles {
	async init(Pages, Options) {
		const Ready = await super.init(Pages, Options);
		return { emscriptenOpts: { ...Ready.emscriptenOpts, Sides, Calls } };
	}
}

const Settings = { shared_buffers: "1MB", max_connections: "3", wal_buffers: "64kB", work_mem: "1MB", maintenance_work_mem: "2MB", temp_buffers: "800kB", max_wal_size: "4MB", min_wal_size: "2MB", wal_init_zero: "off", full_page_writes: "off", wal_level: "minimal", max_wal_senders: "0", max_replication_slots: "0", autovacuum: "off", jit: "off", max_locks_per_transaction: "32", track_activities: "off", track_counts: "off", update_process_title: "off", effective_cache_size: "4MB", random_page_cost: "1.1", max_stack_depth: "100kB", checkpoint_timeout: "1d" };

export class Engine {
	static async Start(Store) {
		const Files = new PreparedFiles(Store, Image);
		const Notes = [];
		const Pages = new PGlite({
			fs: Files,
			pgliteWasmModule: Postgres,
			initdbWasmModule: Postgres,
			fsBundle: { arrayBuffer: async () => Support },
			initialMemory: 16 * 1048576,
			maximumMemory: 72 * 1048576,
			debug: 0,
			onStderr: (Line) => {
				Notes.push(Line);
				if (Notes.length > 20) Notes.shift();
				return false;
			},
			startParams: [...PGlite.defaultStartParams, ...Object.entries(Settings).flatMap(([Name, Value]) => ["-c", `${Name}=${Value}`])],
		});
		try {
			await Pages.waitReady;
		} catch (Caught) {
			throw new Error(`The database did not start: ${Caught?.message ?? Caught}. ${Notes.join(" | ")}`);
		}
		return new Engine(Pages, Files);
	}

	constructor(Pages, Files) {
		this.Pages = Pages;
		this.Files = Files;
		this.Statements = 0;
	}

	get MemoryBytes() {
		return this.Pages.Module.HEAPU8.length;
	}

	get IsInTransaction() {
		return this.Pages.isInTransaction();
	}

	Send(Message) {
		const Parser = new protocol.Parser();
		const Answer = { Fields: [], Rows: [], Command: "", Count: null, Error: null };
		void this.Pages.execProtocolRawStream(Message, {
			syncToFs: false,
			onRawData: (Bytes) => Parser.parse(Bytes, (Item) => {
				if (Item.name === "dataRow") Answer.Rows.push(Item.fields);
				else if (Item.name === "rowDescription") {
					Answer.Fields = Item.fields.map((Field) => [Field.name, Field.dataTypeID]);
					Answer.Rows = [];
				} else if (Item.name === "commandComplete") {
					const Parts = Item.text.split(" ");
					Answer.Command = Parts[0];
					Answer.Count = /^\d+$/.test(Parts.at(-1)) ? Number(Parts.at(-1)) : null;
				} else if (Item.name === "error" && !Answer.Error) Answer.Error = { message: Item.message, severity: Item.severity, code: Item.code, detail: Item.detail, hint: Item.hint, where: Item.where, schema: Item.schema, table: Item.table, column: Item.column, constraint: Item.constraint, routine: Item.routine };
			}),
		});
		this.Statements++;
		return Answer;
	}

	Query(Text, Values = []) {
		const { serialize: Write } = protocol;
		if (Values.length === 0) return this.Send(Write.query(Text));
		const Parts = [Write.parse({ text: Text }), Write.bind({ values: Values }), Write.describe({ type: "P" }), Write.execute({}), Write.sync()];
		const Whole = new Uint8Array(Parts.reduce((Total, Part) => Total + Part.byteLength, 0));
		let At = 0;
		for (const Part of Parts) {
			Whole.set(new Uint8Array(Part.buffer ?? Part, Part.byteOffset ?? 0, Part.byteLength), At);
			At += Part.byteLength;
		}
		return this.Send(Whole);
	}

	Settle() {
		if (!this.IsInTransaction || this.Files.Dirty.size > 64) this.Files.Flush();
	}
}
