import { headers } from "next/headers";

export async function JsonLd(Props: { Data: Record<string, unknown> }) {
	return <script type="application/ld+json" nonce={(await headers()).get("x-nonce") ?? undefined} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...Props.Data }).replace(/</g, "\\u003c") }} />;
}
