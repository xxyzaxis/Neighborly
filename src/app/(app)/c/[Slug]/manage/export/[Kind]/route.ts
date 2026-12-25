import { and, eq, isNull } from "drizzle-orm";

import { Db, Tables } from "@/server/db";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { ExportCsv } from "@/server/services/community-analytics";
import { GetViewer } from "@/server/session";

export async function GET(_Request: Request, Context: { params: Promise<{ Slug: string; Kind: string }> }) {
	const [{ Slug, Kind }, Viewer, T] = await Promise.all([Context.params, GetViewer(), GetT()]);
	if (!Viewer) return new Response(T("Sign in to continue."), { status: 401 });
	const [Community] = await Db.select({ Id: Tables.Communities.Id }).from(Tables.Communities).where(and(eq(Tables.Communities.Slug, Slug), isNull(Tables.Communities.DeletedAt)));
	if (!Community) return new Response(T("Not found."), { status: 404 });
	try {
		const File = await ExportCsv(Viewer, Community.Id, Kind);
		return new Response(File.Body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${File.Name}"`, "Cache-Control": "private, no-store" } });
	} catch (Caught) {
		if (!(Caught instanceof AppError)) throw Caught;
		return new Response(T(Caught.message, Caught.Params), { status: Caught.Code === "rate_limited" ? 429 : Caught.Code === "not_found" ? 404 : 403 });
	}
}
