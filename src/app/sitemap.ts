import type { MetadataRoute } from "next";

import { Env } from "@/server/env";
import { ListPublicBusinesses } from "@/server/services/businesses";
import { ListPublicSlugs } from "@/server/services/places";

export const dynamic = "force-dynamic";

export default async function Sitemap(): Promise<MetadataRoute.Sitemap> {
	const Pages = ["", "/how-it-works", "/explore", "/for-organizations", "/for-business", "/pricing", "/faq", "/about", "/support", "/guidelines", "/privacy", "/terms", "/cookies"];
	const [Communities, Businesses] = await Promise.all([ListPublicSlugs(), ListPublicBusinesses()]);
	return [...Pages.map((Path) => ({ url: `${Env.APP_URL}${Path}`, changeFrequency: "monthly" as const, priority: Path === "" ? 1 : 0.6 })), ...Communities.map((Row) => ({ url: `${Env.APP_URL}/explore/${Row.Slug}`, lastModified: Row.CreatedAt, changeFrequency: "weekly" as const, priority: 0.5 })), ...Businesses.map((Row) => ({ url: `${Env.APP_URL}/b/${Row.Slug}`, changeFrequency: "weekly" as const, priority: 0.5 }))];
}
