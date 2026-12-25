import { NextResponse, type NextRequest } from "next/server";

export function proxy(Request: NextRequest) {
	if (Request.headers.get("user-agent")?.includes("NoPurchases") && /^\/(pricing|for-business|for-organizations|settings\/subscriptions)(\/|$)|\/billing(\/|$)/.test(Request.nextUrl.pathname)) return NextResponse.redirect(new URL("/home", Request.url));
	const Nonce = Buffer.from(crypto.randomUUID()).toString("base64");
	const IsDevelopment = process.env.NODE_ENV === "development";
	const MapHost = new URL(process.env.MAP_STYLE_URL || "https://tiles.openfreemap.org/").origin;
	const Policy = [
		"default-src 'self'",
		`script-src 'self' 'nonce-${Nonce}' 'strict-dynamic'${IsDevelopment ? " 'unsafe-eval'" : ""}`,
		"style-src 'self' 'unsafe-inline'",
		`img-src 'self' blob: data: https://*.googleusercontent.com ${MapHost}`,
		"font-src 'self'",
		`connect-src 'self' ${MapHost}${IsDevelopment ? " ws:" : ""}`,
		"worker-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	].join("; ");
	const Forwarded = new Headers(Request.headers);
	Forwarded.set("x-nonce", Nonce);
	Forwarded.set("x-path", Request.nextUrl.pathname + Request.nextUrl.search);
	Forwarded.set("Content-Security-Policy", Policy);
	const Response = NextResponse.next({ request: { headers: Forwarded } });
	Response.headers.set("Content-Security-Policy", Policy);
	return Response;
}

export const config = { matcher: [{ source: "/((?!api|\\.well-known|_next/static|_next/image|icons|favicon.ico|sw.js|manifest.webmanifest).*)" }] };
