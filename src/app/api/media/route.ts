import { RunAction } from "@/server/action";
import { AppError } from "@/server/errors";
import { StoreImage } from "@/server/media";
import { RequireViewer } from "@/server/session";

export async function POST(Request: Request) {
	const Origin = Request.headers.get("origin");
	if (Origin && new URL(Origin).host !== Request.headers.get("host")) return Response.json({ Ok: false, Error: "Cross-site request refused.", Code: "forbidden" }, { status: 403 });
	const Outcome = await RunAction(async () => {
		const Actor = await RequireViewer();
		const Uploaded = (await Request.formData()).get("file");
		if (!(Uploaded instanceof File)) throw new AppError("Choose an image to upload.");
		return StoreImage(Actor, Uploaded);
	});
	return Response.json(Outcome, { status: Outcome.Ok ? 200 : Outcome.Code === "unauthenticated" ? 401 : 400 });
}
