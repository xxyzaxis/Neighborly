import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SafeNext, WithNext } from "@/features/account/next";
import { CommunitiesStep, InterestsStep, PlaceStep, ProfileStep, WelcomeStep } from "@/features/account/onboarding";
import { LanguageSwitch } from "@/features/site/language-switch";
import { Db, Tables } from "@/server/db";
import { GetT } from "@/server/i18n";
import { HasAcceptedTerms } from "@/server/services/account";
import { ReadIntent } from "@/server/services/intent";
import { GetPlace, ListNearbyCommunities } from "@/server/services/places";
import { RequirePageViewer } from "@/server/session";
import { Cx } from "@/ui/cx";
import { BackLink } from "@/ui/display";
import { Logo } from "@/ui/logo";

const Steps = ["welcome", "place", "communities", "profile", "interests"] as const;

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Welcome"), robots: { index: false } };
}

export default async function OnboardingPage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const [Query, T, Viewer, Jar] = await Promise.all([Props.searchParams, GetT(), RequirePageViewer(), cookies()]);
	const Next = SafeNext(Query.next);
	if (Viewer.OnboardedAt) redirect(Next);
	const HasTerms = await HasAcceptedTerms(Viewer);
	const Wanted = Steps.find((Item) => Item === (Query.step ?? Jar.get("onboarding")?.value)) ?? "welcome";
	const Step = HasTerms ? Wanted : "welcome";
	const Position = Steps.indexOf(Step);
	const Counted = Steps.slice(1);
	const Memberships = await Db.select({ Id: Tables.Communities.Id, Name: Tables.Communities.Name, Status: Tables.Memberships.Status, AwaitsEmail: Tables.Memberships.AwaitsEmail }).from(Tables.Memberships).innerJoin(Tables.Communities, eq(Tables.Communities.Id, Tables.Memberships.CommunityId)).where(eq(Tables.Memberships.UserId, Viewer.Id)).orderBy(Tables.Communities.Name);
	const Mine = Memberships.filter((Row) => Row.Status !== "banned").map((Row) => ({ Id: Row.Id, Name: Row.Name, IsPending: Row.Status === "pending", AwaitsEmail: Row.AwaitsEmail }));
	const Heading = {
		welcome: [T("Welcome, {name}", { name: Viewer.Name.split(" ")[0]! }), T("Four short steps and you are in. You can change everything later.")],
		place: [T("Find your neighborhood"), T("This shows you communities nearby. Other people do not see it.")],
		communities: [T("Join your communities"), T("Your building, your street, your interest groups. Join as many as you like.")],
		profile: [T("Introduce yourself to neighbors"), T("People reply sooner to someone they can recognize in the stairwell.")],
		interests: [T("What are you interested in?"), T("We use this to order what you see first. Nothing is hidden from you.")],
	}[Step];
	const Previous = Steps[Position - 1];
	return (
		<div className="min-h-dvh px-5 sm:px-10">
			<header className="mx-auto flex h-[calc(4rem+env(safe-area-inset-top))] max-w-[600px] items-center justify-between pt-[env(safe-area-inset-top)]"><Logo /><LanguageSwitch /></header>
			<main className="mx-auto max-w-[600px] pt-3 pb-8 sm:pt-12 sm:pb-20">
				{Position > 0 && <div role="img" aria-label={T("Step {n} of {total}", { n: Position, total: Counted.length })} className="mb-8 flex gap-1.5">{Counted.map((Item, Index) => <span key={Item} className={Cx("h-1 flex-1 rounded-full", Index < Position ? "bg-brand" : "bg-line")} />)}</div>}
				{Previous && <BackLink Href={`${WithNext("/onboarding", Next)}${Next === "/home" ? "?" : "&"}step=${Previous}`} Label={T("Back")} />}
				<h1 className="text-3xl">{Heading[0]}</h1>
				<p className="mt-2 mb-8 text-base text-muted">{Heading[1]}</p>
				{Step === "welcome" && <WelcomeStep Next={Next} NeedsTerms={!HasTerms} Invited={await ReadIntent(Viewer, Next, Viewer.Id)} IsConfirmed={Viewer.EmailVerified} />}
				{Step === "place" && <PlaceStep Next={Next} Place={await ReadPlace(Viewer.PlaceId)} />}
				{Step === "communities" && <CommunitiesStep Next={Next} Mine={Mine} PlaceName={(await GetPlace(Viewer.PlaceId))?.Name ?? null} Code={/^\/join\/([^/?#]+)/.exec(Next)?.[1] ?? ""} Nearby={(await ListNearbyCommunities(Viewer, Viewer.PlaceId)).map(({ Id, Name, Kind, Privacy, Description, LogoId, PlaceName, Members, Status }) => ({ Id, Name, Kind, Privacy, Description, LogoId, PlaceName, Members, Status }))} />}
				{Step === "profile" && <ProfileStep Next={Next} Name={Viewer.Name} PhotoId={Viewer.Image} Bio={(await Db.select({ Bio: Tables.Profiles.Bio }).from(Tables.Profiles).where(eq(Tables.Profiles.UserId, Viewer.Id)))[0]?.Bio ?? ""} />}
				{Step === "interests" && <InterestsStep Next={Next} Chosen={Viewer.Interests} HasCommunity={Mine.length > 0} />}
			</main>
		</div>
	);
}

async function ReadPlace(Id: string | null) {
	const Place = await GetPlace(Id);
	return Place && { Id: Place.Id, Name: Place.Name, Region: Place.Region, PostalCode: "" };
}
