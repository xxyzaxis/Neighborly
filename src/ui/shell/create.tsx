"use client";

import { CalendarPlus, ChartBar, CircleHelp, Gift, HandHeart, Megaphone, MessageSquareText, PawPrint, Star, Tag, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { useT } from "@/i18n/client";

import { Dialog } from "../dialog";
import { useShell } from "./place";

export function CreateDialog(Props: { IsOpen: boolean; OnClose: () => void }) {
	const T = useT();
	const { Communities, PageId } = useShell();
	const Page = Communities.find((Item) => Item.Id === PageId);
	const HrefOf = (Href: string) => (!Page || (Href.endsWith("kind=announcement") && !Page.CanManage) ? Href : `${Href}${Href.includes("?") ? "&" : "?"}community=${Page.Id}`);
	const Groups = [
		{
			Heading: T("Share with neighbors"),
			Items: [
				{ Icon: MessageSquareText, Label: T("Write a post"), Hint: T("News, thoughts, photos"), Href: "/create" },
				{ Icon: CircleHelp, Label: T("Ask a question"), Hint: T("Someone nearby knows"), Href: "/create?kind=question" },
				{ Icon: Star, Label: T("Recommend something"), Hint: T("A place or a person you trust"), Href: "/create?kind=recommendation" },
				{ Icon: ChartBar, Label: T("Start a poll"), Hint: T("Let neighbors decide"), Href: "/create?kind=poll" },
			],
		},
		{
			Heading: T("Get things done"),
			Items: [
				{ Icon: HandHeart, Label: T("Ask for or offer help"), Hint: T("A hand, a ladder, an hour"), Href: "/help/new" },
				{ Icon: Tag, Label: T("Sell or lend something"), Hint: T("List it in a minute"), Href: "/market/new" },
				{ Icon: Gift, Label: T("Give something away"), Hint: T("Free to a good home"), Href: "/market/new?type=free" },
				{ Icon: CalendarPlus, Label: T("Plan an event"), Hint: T("Bring people together"), Href: "/events/new" },
			],
		},
		{
			Heading: T("Let people know"),
			Items: [
				{ Icon: PawPrint, Label: T("Lost or found"), Hint: T("Pets, keys, anything"), Href: "/lost/new" },
				{ Icon: TriangleAlert, Label: T("Report an issue"), Hint: T("Broken light, pothole"), Href: "/issues/new" },
				...(Communities.some((Item) => Item.CanManage) ? [{ Icon: Megaphone, Label: T("Official announcement"), Hint: T("Everyone gets a notification"), Href: "/create?kind=announcement" }] : []),
			],
		},
	];
	return (
		<Dialog IsOpen={Props.IsOpen} OnClose={Props.OnClose} Title={T("What would you like to do?")} Description={Page && Communities.length > 1 ? T("For {name}. You can change that on the next page.", { name: Page.Name }) : undefined} Size="lg">
			<div className="space-y-5">
				{Groups.map((Group) => (
					<section key={Group.Heading}>
						<h3 className="mb-1 text-sm text-muted">{Group.Heading}</h3>
						<ul className="-mx-2 grid sm:grid-cols-2">
							{Group.Items.map((Item) => (
								<li key={Item.Href}>
									<Link href={HrefOf(Item.Href)} onClick={Props.OnClose} className="flex min-h-14 items-center gap-3 rounded-md px-2 py-2 hover:bg-hover">
										<Item.Icon className="size-5 shrink-0 text-brand" aria-hidden />
										<span><span className="block font-medium">{Item.Label}</span><span className="block text-sm text-muted">{Item.Hint}</span></span>
									</Link>
								</li>
							))}
						</ul>
					</section>
				))}
			</div>
		</Dialog>
	);
}
