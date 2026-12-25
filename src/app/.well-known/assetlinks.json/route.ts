import { Env } from "@/server/env";

export const dynamic = "force-dynamic";

export function GET() {
	const Fingerprints = Env.ANDROID_CERT_FINGERPRINTS?.split(",").map((Item) => Item.trim()).filter(Boolean) ?? [];
	if (Fingerprints.length === 0) return new Response(null, { status: 404 });
	return Response.json([{ relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"], target: { namespace: "android_app", package_name: "app.neighborly.android", sha256_cert_fingerprints: Fingerprints } }]);
}
