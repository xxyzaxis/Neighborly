import type { Metadata } from "next";

export function PageMeta(Title: string, Description: string, Path: string): Metadata {
	return { title: Title, description: Description, alternates: { canonical: Path }, openGraph: { title: Title, description: Description, url: Path, siteName: "Neighborly", type: "website" }, twitter: { card: "summary_large_image", title: Title, description: Description } };
}
