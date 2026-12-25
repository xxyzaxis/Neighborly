import { readFile } from "node:fs/promises";
import path from "node:path";

import { ImageResponse } from "next/og";

import { GetT } from "@/server/i18n";

export const alt = "Neighborly";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function SocialImage() {
	const Fonts = path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans");
	const [T, Bold, Regular] = await Promise.all([GetT(), readFile(path.join(Fonts, "Geist-SemiBold.ttf")), readFile(path.join(Fonts, "Geist-Regular.ttf"))]);
	return new ImageResponse(
		<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: "#faf8f4", color: "#1f2421", fontFamily: "Geist" }}>
			<div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 36, fontWeight: 600 }}>
				<svg width="60" height="60" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#1f6b52" /><path d="M7.5 23.5V14l5.25-4.5L18 14v9.5M18 17l3-2.6 3.5 3v6.1" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
				Neighborly
			</div>
			<div style={{ display: "flex", fontSize: 98, fontWeight: 600, letterSpacing: -4, lineHeight: 1.03, maxWidth: 980 }}>{T("A better neighborhood starts here.")}</div>
			<div style={{ display: "flex", borderTop: "2px solid #e7e2d8", paddingTop: 28, fontSize: 30, color: "#5f655f" }}>{T("Your neighborhood, finally connected.")}</div>
		</div>,
		{ ...size, fonts: [{ name: "Geist", data: Bold, weight: 600 }, { name: "Geist", data: Regular, weight: 400 }] },
	);
}
