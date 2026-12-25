import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LoadProfile } from "@/features/business/load";
import { DayNames, IntervalsOf } from "@/features/business/hours";
import { CategoryLabel } from "@/features/business/parts";
import { BusinessProfileView } from "@/features/business/profile";
import { Today } from "@/lib/zoned";
import { Env } from "@/server/env";
import { GetT } from "@/server/i18n";
import { GetBusiness } from "@/server/services/businesses";
import { GetViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { MediaUrl, Notice } from "@/ui/display";

export async function generateMetadata(Props: { params: Promise<{ Slug: string }> }): Promise<Metadata> {
	const [T, Business] = await Promise.all([GetT(), GetBusiness((await Props.params).Slug)]);
	if (!Business) notFound();
	const Description = Business.Description.slice(0, 160) || `${T(CategoryLabel(Business.Category))}, ${Business.Address || Business.ServiceArea}`;
	return { title: Business.Name, description: Description, alternates: { canonical: `/b/${Business.Slug}` }, openGraph: { title: Business.Name, description: Description, images: Business.CoverId ? [MediaUrl(Business.CoverId, 960)] : undefined } };
}

export default async function PublicBusinessPage(Props: { params: Promise<{ Slug: string }>; searchParams: Promise<{ reviews?: string }> }) {
	const { Slug } = await Props.params;
	const [Loaded, Reader] = await Promise.all([LoadProfile(Slug, null, (await Props.searchParams).reviews), GetViewer()]);
	const { Business, T } = Loaded;
	const Facts = {
		"@context": "https://schema.org",
		"@type": "LocalBusiness",
		name: Business.Name,
		description: Business.Description || undefined,
		url: `${Env.APP_URL}/b/${Business.Slug}`,
		image: Business.CoverId ? `${Env.APP_URL}${MediaUrl(Business.CoverId)}` : undefined,
		telephone: Business.Phone || undefined,
		address: Business.Address || undefined,
		areaServed: Business.ServiceArea || undefined,
		aggregateRating: Business.RatingCount > 0 ? { "@type": "AggregateRating", ratingValue: (Business.RatingSum / Business.RatingCount).toFixed(1), reviewCount: Business.RatingCount } : undefined,
		openingHoursSpecification: [
			...Object.entries(DayNames).flatMap(([Day, Name]) => IntervalsOf(Business.Hours[Day]).map((Item) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: Name, opens: Item.Open, closes: Item.Close === "24:00" ? "23:59" : Item.Close }))),
			...Business.HourExceptions.filter((Item) => Item.To >= Today()).flatMap((Item) => (Item.Hours.length > 0 ? Item.Hours : [{ Open: "00:00", Close: "00:00" }]).map((Range) => ({ "@type": "OpeningHoursSpecification", validFrom: Item.From, validThrough: Item.To, opens: Range.Open, closes: Range.Close }))),
		],
	};
	return (
		<div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 lg:px-8">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(Facts).replace(/</g, "\\u003c") }} />
			<BusinessProfileView {...Loaded} />
			<Notice Tone="brand" className="mt-8" Title={T("Know this place?")} Action={<LinkButton href={Reader ? `/directory/${Business.Slug}` : `/login?next=${encodeURIComponent(`/directory/${Business.Slug}`)}`} Size="sm">{Reader ? T("Open in the app") : T("Sign in")}</LinkButton>}>{T("Members can write reviews, save places, and message the owner.")}</Notice>
		</div>
	);
}
