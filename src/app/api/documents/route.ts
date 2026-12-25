import { RunAction } from "@/server/action";
import { AppError } from "@/server/errors";
import { StoreDocument } from "@/server/media";
import { RequireViewer } from "@/server/session";

export async function POST(Request: Request) {
	const Origin = Request.headers.get("origin");
	if (Origin && new URL(Origin).host !== Request.headers.get("host")) return Response.json({ Ok: false, Error: "Cross-site request refused.", Code: "forbidden" }, { status: 403 });
	const Outcome = await RunAction(async () => {
		const Actor = await RequireViewer();
		if (Number(Request.headers.get("content-length") ?? 0) > 11 * 1024 * 1024) throw new AppError("That document is larger than 10 MB. Choose a smaller one.");
		const Uploaded = (await Request.formData()).get("file");
		if (!(Uploaded instanceof File)) throw new AppError("Choose a document to upload.");
		return StoreDocument(Actor, Uploaded);
	});
	return Response.json(Outcome, { status: Outcome.Ok ? 200 : Outcome.Code === "unauthenticated" ? 401 : 400 });
}
