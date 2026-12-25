import { readFile } from "node:fs/promises";
import path from "node:path";

import { ImageResponse } from "next/og";

import { GetT } from "@/server/i18n";

export const alt = "Neighborly";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function SocialImage() {
	const Fonts = path.join(process.cwd(), "node_modules/@fontsource/young-serif/files");
	const [T, Latin, Extended] = await Promise.all([GetT(), readFile(path.join(Fonts, "young-serif-latin-400-normal.woff")), readFile(path.join(Fonts, "young-serif-latin-ext-400-normal.woff"))]);
	const Lit = [1, 6, 8, 13, 15];
	return new ImageResponse(
		<div style={{ width: "100%", height: "100%", display: "flex", background: "#f3f0e6", color: "#19221e", fontFamily: "Young, Extended" }}>
			<div style={{ width: 760, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "60px 0 60px 64px" }}>
				<div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, letterSpacing: -1 }}>
					<svg width="56" height="56" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#1c5a45" /><path d="M7.5 23.5V14l5.25-4.5L18 14v9.5M18 17l3-2.6 3.5 3v6.1" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
					Neighborly
				</div>
				<div style={{ display: "flex", fontSize: 92, letterSpacing: -3, lineHeight: 1, maxWidth: 640 }}>{T("Someone three doors down has a ladder.")}</div>
			</div>
			<div style={{ width: 440, height: "100%", display: "flex", flexWrap: "wrap", alignContent: "flex-start", gap: 34, padding: "0 0 0 50px", background: "#12332a" }}>
				{Array.from({ length: 16 }, (_Unused, Position) => <div key={Position} style={{ display: "flex", width: 98, height: 118, marginTop: Position < 3 ? -20 : 0, border: "5px solid #ece6d6", borderBottom: "12px solid #b9b29f", background: Lit.includes(Position) ? "#f4bc52" : "#1d463a" }} />)}
			</div>
			<svg width="250" height="470" viewBox="0 0 250 470" style={{ position: "absolute", left: 640, bottom: 0 }}>
				{Array.from({ length: 10 }, (_Unused, Step) => <path key={Step} d={`M${10 + 17 * (Step + 1)} ${470 - 42 * (Step + 1)}h56`} stroke="#dda04f" strokeWidth="8" />)}
				<path d="M6 470L190 14M62 470L246 14" stroke="#c98a3a" strokeWidth="10" />
			</svg>
		</div>,
		{ ...size, fonts: [{ name: "Young", data: Latin, weight: 400 }, { name: "Extended", data: Extended, weight: 400 }] },
	);
}
