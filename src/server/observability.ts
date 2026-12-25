import "server-only";

import { Db, Tables } from "./db";

export async function LogError(Source: string, Caught: unknown, Path = "") {
	const Failure = Caught instanceof Error ? Caught : new Error(String(Caught));
	const Message = Failure.message.split("\nparams:")[0]!.slice(0, 500);
	console.error(`[${Source}]`, Failure);
	try {
		await Db.insert(Tables.ErrorLogs).values({ Source, Message, Stack: (Failure.stack ?? "").split("\n").filter((Line) => Line.trim().startsWith("at ")).slice(0, 15).join("\n"), Path: Path.split("?")[0]!.slice(0, 200) });
	} catch (Nested) {
		console.error("[observability] could not store error", Nested);
	}
}
