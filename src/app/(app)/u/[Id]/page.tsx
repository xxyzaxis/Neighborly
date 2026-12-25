import { EyeOff, PenLine, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PersonPosts } from "@/features/account/person-posts";
import { ProfileActions } from "@/features/account/profile-actions";
import { LangOf } from "@/features/feed/text";
import { PriceText } from "@/features/market/labels";
import { Interests, Roles } from "@/lib/catalog";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetProfile } from "@/server/services/profiles";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Avatar, Badge, Picture, VerifiedMark } from "@/ui/display";
import { FormatDate } from "@/ui/time";

const Load = cache(async (Id: string) =>
	GetProfile(await RequirePageViewer(), Id).catch((Caught) => {
		if (Caught instanceof AppError && Caught.Code === "not_found") notFound();
		throw Caught;
	}),
);

export async function generateMetadata(Props: { params: Promise<{ Id: string }> }): Promise<Metadata> {
	return { title: (await Load(decodeURIComponent((await Props.params).Id))).Name };
}

export default async function ProfilePage(Props: { params: Promise<{ Id: string }> }) {
	const [T, Person] = await Promise.all([GetT(), Load(decodeURIComponent((await Props.params).Id))]);
	if (Person.IsMinimal) {
		return (
			<div className="max-w-xl">
				<div className="flex items-center gap-4"><Avatar Name={Person.Name} Size="lg" /><h1 className="text-2xl">{Person.Name}</h1></div>
				<p className="mt-4 mb-5 text-muted">{Person.IsBlocked ? T("You blocked this person. You do not see each other's posts and cannot write to each other.") : T("You do not share a community, so there is nothing more to see here.")}</p>
				<ProfileActions PersonId={Person.Id} Name={Person.Name} IsNeighbor={false} CanMessage={Person.CanMessage} IsRequest={Person.IsRequest} ConversationId={Person.ConversationId} IsFollowing={false} IsMuted={Person.IsMuted} IsBlocked={Person.IsBlocked} />
			</div>
		);
	}
	const Private = (Text: string) => <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><EyeOff className="size-3.5 shrink-0" aria-hidden />{Text}</p>;
	return (
		<>
			<header className="flex flex-col gap-5 border-b border-line pb-7 sm:flex-row sm:items-start">
				<Avatar Name={Person.Name} Image={Person.Image} Size="xl" className="sm:size-24" />
				<div className="min-w-0 flex-1">
					<h1 className="text-2xl wrap-anywhere">{Person.Name}</h1>
					<p className="mt-0.5 text-sm text-muted">{T("On Neighborly since {date}", { date: FormatDate(Person.JoinedAt, T.Language, { month: "long", year: "numeric" }) })}</p>
					{Person.Bio ? <p lang={LangOf(Person.Bio, T.Language)} className="mt-3 max-w-prose whitespace-pre-line wrap-anywhere">{Person.Bio}</p> : Person.IsSelf && <p className="mt-3 text-muted">{T("Add a sentence about yourself so neighbors know who they are talking to.")}</p>}
					{Person.Interests.length > 0 && <ul aria-label={T("Interests")} className="mt-3 flex flex-wrap gap-1.5">{Person.Interests.map((Key) => <li key={Key}><Badge>{T(Interests[Key as keyof typeof Interests] ?? Key)}</Badge></li>)}</ul>}
				</div>
				{Person.IsSelf ? <LinkButton href="/settings/profile" Icon={<PenLine />} className="self-start">{T("Edit profile")}</LinkButton> : <ProfileActions PersonId={Person.Id} Name={Person.Name} IsNeighbor CanMessage={Person.CanMessage} ConversationId={Person.ConversationId} IsFollowing={Person.IsFollowing} IsMuted={Person.IsMuted} IsBlocked={false} CommunityId={Person.Shared[0]?.Id} />}
			</header>
			<div className="grid gap-x-12 gap-y-8 pt-7 lg:grid-cols-[minmax(0,1fr)_300px]">
				<div className="order-2 min-w-0 lg:order-1">
					{[
						{ Title: T("Offering now"), Items: (Person.Listings ?? []).filter((Item) => Item.Type !== "wanted") },
						{ Title: T("Looking for"), Items: (Person.Listings ?? []).filter((Item) => Item.Type === "wanted") },
					].filter((Group) => Group.Items.length > 0).map((Group) => (
						<section key={Group.Title} className="mb-9">
							<h2 className="text-lg">{Group.Title}</h2>
							{Person.Hidden?.Listings && Private(T("Only you see this section."))}
							<ul className="-mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:mx-0 sm:px-0">
								{Group.Items.map((Item) => (
									<li key={Item.Id} className="w-36 shrink-0">
										<Link href={`/market/${Item.Id}`} className="group block">
											{Item.MediaId ? <Picture MediaId={Item.MediaId} Alt="" Width={480} className="aspect-square w-full rounded-lg bg-sunken object-cover" /> : <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-lg bg-sunken text-muted"><Tag className="size-6" strokeWidth={1.5} /></span>}
											<span className="mt-1.5 block font-semibold">{PriceText(T, Item)}</span>
											<span lang={LangOf(Item.Title, T.Language)} className="line-clamp-2 text-sm group-hover:underline">{Item.Title}</span>
										</Link>
									</li>
								))}
							</ul>
						</section>
					))}
					<section>
						<h2 className="text-lg">{T("Posts")}</h2>
						{Person.Hidden?.Posts && Private(T("Only you see this section."))}
						{Person.Posts === null ? <p className="mt-2 text-muted">{T("Nothing here yet.")}</p> : Person.Posts.Rows.length > 0 ? <PersonPosts key={Person.Id} PersonId={Person.Id} {...Person.Posts} /> : <p className="mt-2 text-muted">{Person.IsSelf ? T("You have not posted yet. Say hello or ask a question.") : T("Nothing here yet.")}</p>}
					</section>
				</div>
				<aside className="order-1 lg:order-2">
					<h2 className="text-lg">{Person.IsSelf ? T("Your communities") : T("Communities you share")}</h2>
					{Person.Shared.length === 0 && <p className="mt-2 text-muted">{T("You have not joined a community yet.")} <Link href="/communities" className="font-medium text-brand-ink underline underline-offset-2">{T("Find or start a community")}</Link></p>}
					<ul className="mt-1 divide-y divide-line">
						{Person.Shared.map((Item) => (
							<li key={Item.Id}>
								<Link href={`/c/${Item.Slug}`} className="group flex min-h-14 items-center gap-3 py-2.5">
									<Avatar Name={Item.Name} Image={Item.LogoId} Size="sm" IsSquare />
									<span className="min-w-0 flex-1">
										<span className="flex items-center gap-1"><span className="truncate font-medium group-hover:underline">{Item.Name}</span>{Item.IsVerified && <VerifiedMark Label={T("Verified resident")} />}</span>
										<span className="block text-sm text-muted">{[T(Roles[Item.Role]), Item.IsVerified ? T("verified") : null].filter(Boolean).join(", ")}</span>
									</span>
								</Link>
							</li>
						))}
						{Person.Others.map((Item) => (
							<li key={Item.Id}><Link href={`/c/${Item.Slug}`} className="group flex min-h-14 items-center gap-3 py-2.5"><Avatar Name={Item.Name} Image={Item.LogoId} Size="sm" IsSquare /><span className="min-w-0"><span className="block truncate font-medium group-hover:underline">{Item.Name}</span><span className="block text-sm text-muted">{T("You are not a member")}</span></span></Link></li>
						))}
					</ul>
					{Person.IsSelf && <p className="mt-3 text-sm text-muted">{Person.Hidden?.Communities ? T("Others see only the communities you share with them.") : T("Others also see the public communities you belong to.")} <Link href="/settings/privacy" className="font-medium text-brand-ink underline underline-offset-2">{T("Change")}</Link></p>}
				</aside>
			</div>
		</>
	);
}
