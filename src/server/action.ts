import "server-only";

import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

import { AppError, type Result } from "./errors";
import { GetT } from "./i18n";
import { LogError } from "./observability";

export async function RunAction<Data>(Work: () => Promise<Data>): Promise<Result<Data>> {
	try {
		return { Ok: true, Data: await Work() };
	} catch (Caught) {
		unstable_rethrow(Caught);
		const T = await GetT();
		if (Caught instanceof AppError) return { Ok: false, Error: T(Caught.message, Caught.Params), Code: Caught.Code, Field: Caught.Field, ...(Caught.Details ? { Details: Caught.Details } : {}) };
		if (Caught instanceof ZodError) {
			const Issue = Caught.issues[0];
			return { Ok: false, Error: T(Issue?.message ?? "Check the form and try again."), Code: "invalid", Field: Issue?.path.join(".") };
		}
		await LogError("action", Caught);
		return { Ok: false, Error: T("Something went wrong on our side. Try again in a moment."), Code: "internal" };
	}
}
