import { Building2, CreditCard, Lock, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AddColleagueButton, ColleagueMenu, LinkCommunityButton, OrganizationSettings, UnlinkButton } from "@/features/platform/organization-forms";
import { CommunityKinds, OrganizationKinds } from "@/lib/catalog";
import { AppError } from "@/server/errors";
import { GetT } from "@/server/i18n";
import { GetPortal } from "@/server/services/organizations";
import { RequirePageViewer } from "@/server/session";
import { LinkButton } from "@/ui/button";
import { Cx } from "@/ui/cx";
import { Avatar, Empty, Notice, PageHeader, VerifiedMark } from "@/ui/display";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Organization") };
}

export default async function OrganizationPage(Props: { params: Promise<{ Slug: string }> }) {
	const [Viewer, T, { Slug }] = await Promise.all([RequirePageViewer(), GetT(), Props.params]);
	const Portal = await GetPortal(Viewer, Slug).catch((Caught) => {
		if (Caught instanceof AppError) notFound();
		throw Caught;
	});
	const { Organization, Communities } = Portal;
	const Sum = (Pick: (Numbers: NonNullable<(typeof Communities)[number]["Numbers"]>) => number) => Communities.reduce((Total, Item) => Total + (Item.Numbers ? Pick(Item.Numbers) : 0), 0);
	const RoleNames = { owner: T("Owner"), admin: T("Administrator"), moderator: T("Staff"), member: T("Staff") };
	const Totals = [
		{ Label: T("Residents"), Value: Sum((Item) => Item.Members) },
		{ Label: T("Waiting to join"), Value: Sum((Item) => Item.Pending) },
		{ Label: T("Open reports"), Value: Sum((Item) => Item.Reports) },
		{ Label: T("Open issues"), Value: Sum((Item) => Item.Issues) },
	];
	return (
		<div>
			<PageHeader
				Back={{ Href: "/organizations", Label: T("Organizations") }}
				Title={<>{Organization.Name} {Organization.IsVerified && <VerifiedMark Label={T("Verified organization")} />}</>}
				Description={Organization.Description || T(OrganizationKinds[Organization.Kind])}
				Actions={<>{Portal.AnnounceSlug && <LinkButton Kind="primary" href={`/c/${Portal.AnnounceSlug}/manage/announcements/new?all=1`} Icon={<Megaphone />}>{T("Write to all buildings")}</LinkButton>}{Portal.CanManage && <><OrganizationSettings {...Organization} IsOwner={Portal.Role === "owner"} /><LinkButton href={`/organizations/${Slug}/billing`} Icon={<CreditCard />}>{T("Billing")}</LinkButton></>}</>}
			/>
			{Portal.HasPlan && Communities.length > 0 && (
				<dl className="mb-8 grid grid-cols-2 gap-y-5 border-y border-line py-4 sm:grid-cols-4">
					{Totals.map((Item) => (
						<div key={Item.Label}><dt className="text-sm text-muted">{Item.Label}</dt><dd className="text-2xl font-semibold">{Item.Value.toLocaleString(T.Language)}</dd></div>
					))}
				</dl>
			)}
			{!Portal.HasPlan && Communities.length > 0 && (
				<Notice Icon={<Lock aria-hidden />} Title={T("The overview is part of the Organization plan")} className="mb-6" Action={Portal.CanManage && <Link href={`/organizations/${Slug}/billing`} className="shrink-0 self-center text-sm font-semibold underline underline-offset-2">{T("See the plan")}</Link>}>
					{T("It shows requests, reports, and issues across all linked communities, and covers their paid tools.")}
				</Notice>
			)}
			<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
				<section aria-labelledby="communities">
					<div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-2">
						<h2 id="communities" className="text-lg">{T("Communities")}</h2>
						{Portal.CanManage && <LinkCommunityButton Slug={Slug} Options={Portal.Linkable} />}
					</div>
					{Communities.length === 0 ? <Empty Icon={<Building2 />} Title={T("No communities linked yet")} Text={T("Link a community you own to see it here.")} /> : (
						<ul className="divide-y divide-line border-t border-line">
							{Communities.map((Item) => {
								const Attention = Item.Numbers ? [
									Item.Numbers.Pending > 0 && T.Count(Item.Numbers.Pending, "{n} request to join", "{n} requests to join"),
									Item.Numbers.Reports > 0 && T.Count(Item.Numbers.Reports, "{n} open report", "{n} open reports"),
									Item.Numbers.Issues > 0 && T.Count(Item.Numbers.Issues, "{n} open issue", "{n} open issues"),
								].filter((Text): Text is string => Boolean(Text)) : [];
								return (
									<li key={Item.Id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-4">
										<Avatar Name={Item.Name} Image={Item.LogoId} IsSquare />
										<div className="min-w-48 flex-1">
											<h3 className="font-semibold">{Item.MyRole ? <Link href={`/c/${Item.Slug}`} className="hover:underline">{Item.Name}</Link> : Item.Name}</h3>
											<p className="text-sm text-muted">{Item.Numbers ? `${T.Count(Item.Numbers.Members, "{n} member", "{n} members")} · ${T("{n} joined in 30 days", { n: Item.Numbers.Joined })} · ${T.Count(Item.Numbers.Posts, "{n} post this week", "{n} posts this week")} · ${T.Count(Item.Numbers.Events, "{n} upcoming event", "{n} upcoming events")}` : T(CommunityKinds[Item.Kind])}</p>
											{Item.Numbers && <p className={Cx("mt-1 text-sm", Attention.length > 0 ? "font-medium text-clay" : "text-muted")}>{Attention.length > 0 ? Attention.join(" · ") : T("Nothing waiting")}</p>}
										</div>
										<div className="flex gap-1">
											{Item.CanOpenManage && <LinkButton Size="sm" href={`/c/${Item.Slug}/manage`}>{T("Manage")}</LinkButton>}
											{Item.CanUnlink && <UnlinkButton Slug={Slug} CommunityId={Item.Id} Name={Item.Name} />}
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</section>
				<section aria-labelledby="people">
					<div className="mb-2 flex min-h-10 items-center justify-between gap-2">
						<h2 id="people" className="text-lg">{T("People")}</h2>
						{Portal.CanManage && <AddColleagueButton Slug={Slug} CanAddAdmins={Portal.Role === "owner"} />}
					</div>
					<ul className="divide-y divide-line border-t border-line">
						{Portal.Members.map((Person) => (
							<li key={Person.Id} className="flex items-center gap-3 py-2">
								<Avatar Name={Person.Name} Image={Person.Image} Size="sm" />
								<span className="min-w-0 flex-1"><span className="block truncate font-medium">{Person.Name}</span><span className="block text-sm text-muted">{RoleNames[Person.Role]}</span></span>
								<ColleagueMenu Slug={Slug} Person={Person} IsSelf={Person.Id === Viewer.Id} IsOwner={Portal.Role === "owner"} CanRemove={Person.Id === Viewer.Id || (Portal.Role === "admin" && Person.Role === "member")} />
							</li>
						))}
					</ul>
					<p className="mt-3 text-sm text-muted">{T("People here see numbers, not posts or messages. To read or moderate a community, they need a role in it.")}</p>
				</section>
			</div>
		</div>
	);
}
