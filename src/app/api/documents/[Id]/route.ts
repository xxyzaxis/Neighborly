import { ReadDocument } from "@/server/media";
import { GetViewer } from "@/server/session";

export async function GET(_Request: Request, Context: { params: Promise<{ Id: string }> }) {
	const { Id } = await Context.params;
	const Found = /^[0-9a-f-]{36}$/.test(Id) ? await ReadDocument(Id, await GetViewer()) : null;
	if (!Found) return new Response(null, { status: 404 });
	const Plain = Found.Name.normalize("NFKD").replace(/[^\x20-\x7e]|["\\%]/g, "") || "document.pdf";
	const Full = encodeURIComponent(Found.Name).replace(/['()*]/g, (Letter) => `%${Letter.charCodeAt(0).toString(16).toUpperCase()}`);
	return new Response(new Uint8Array(Found.Body), {
		headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${Plain}"; filename*=UTF-8''${Full}`, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-store" },
	});
}
