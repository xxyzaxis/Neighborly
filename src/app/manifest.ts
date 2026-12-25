import type { MetadataRoute } from "next";

import { GetT } from "@/server/i18n";

export default async function Manifest(): Promise<MetadataRoute.Manifest> {
	const T = await GetT();
	return {
		id: "/home",
		name: "Neighborly",
		short_name: "Neighborly",
		description: T("Meet your neighbors, discover what's happening nearby, exchange things, and make your local community a better place to live."),
		lang: T.Language,
		start_url: "/home",
		scope: "/",
		display: "standalone",
		background_color: "#faf8f4",
		theme_color: "#faf8f4",
		categories: ["social", "lifestyle"],
		icons: [
			{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
			{ src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
			{ src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
			{ src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
		],
		shortcuts: [
			{ name: T("Messages"), url: "/messages" },
			{ name: T("Write a post"), url: "/create" },
			{ name: T("Events"), url: "/events" },
		],
	};
}
