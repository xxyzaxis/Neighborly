import type { MetadataRoute } from "next";

import { Env } from "@/server/env";

export default function Robots(): MetadataRoute.Robots {
	if (Env.DEMO_MODE) return { rules: { userAgent: "*", disallow: "/" } };
	return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/home", "/settings", "/messages", "/platform", "/onboarding", "/join/"] }, sitemap: `${Env.APP_URL}/sitemap.xml` };
}
