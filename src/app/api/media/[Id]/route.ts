import { ReadMedia } from "@/server/media";
import { GetViewer } from "@/server/session";

export async function GET(Request: Request, Context: { params: Promise<{ Id: string }> }) {
	const { Id } = await Context.params;
	if (!/^[0-9a-f-]{36}$/.test(Id)) return new Response(null, { status: 404 });
	const Wanted = Number(new URL(Request.url).searchParams.get("w"));
	const Found = await ReadMedia(Id, await GetViewer(), [160, 480, 960, 1600].includes(Wanted) ? Wanted : null);
	if (!Found) return new Response(null, { status: 404 });
	return new Response(new Uint8Array(Found.Body), {
		headers: { "content-type": Found.Item.Mime, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cache-control": Found.Item.Scope === "public" ? "public, max-age=31536000, immutable" : "private, max-age=3600" },
	});
}
