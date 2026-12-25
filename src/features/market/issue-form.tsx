"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { CreateIssueAction, FindSimilarAction } from "@/app/(app)/issues/actions";
import { MapView } from "@/features/discover/map-view";
import { LangOf } from "@/features/feed/text";
import { useT } from "@/i18n/client";
import { IssueCategories, IssueStatuses } from "@/lib/catalog";
import type { IssueInput } from "@/server/services/issues";
import { Button } from "@/ui/button";
import { Notice } from "@/ui/display";
import { Choices, Field, Input, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { CommunityField, HasLimit, type WriterCommunity } from "./community-field";
import { IssueIcons } from "./icons";

type Similar = { Id: string; Title: string; Location: string; Status: keyof typeof IssueStatuses };

export function IssueForm(Props: { Communities: WriterCommunity[]; CommunityId: string; Centers: Record<string, { Lat: number; Lng: number }> }) {
	const T = useT();
	const Router = useRouter();
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const [CommunityId, SetCommunityId] = useState(Props.CommunityId);
	const [Category, SetCategory] = useState<string[]>([]);
	const [Title, SetTitle] = useState("");
	const [Location, SetLocation] = useState("");
	const [MediaIds, SetMediaIds] = useState<string[]>([]);
	const [Picked, SetPicked] = useState<{ Lat: number; Lng: number } | null>(null);
	const [Matches, SetMatches] = useState<Similar[]>([]);
	const [IsLeaving, SetIsLeaving] = useState(false);
	useEffect(() => {
		let IsCurrent = true;
		const Timer = setTimeout(async () => {
			if (Title.trim().length < 4) return SetMatches([]);
			const Outcome = await FindSimilarAction(CommunityId, `${Title} ${Location}`.trim(), Category[0]).catch(() => null);
			if (IsCurrent && Outcome?.Ok) SetMatches(Outcome.Data);
		}, 500);
		return () => {
			IsCurrent = false;
			clearTimeout(Timer);
		};
	}, [Title, Location, Category, CommunityId]);
	const Submit = async (Event: FormEvent<HTMLFormElement>) => {
		Event.preventDefault();
		if (IsWorking || IsLeaving) return;
		const Description = String(new FormData(Event.currentTarget).get("Description") ?? "");
		const Outcome = await Run(() => CreateIssueAction({ CommunityId, Title, Location, Description, MediaIds, Category: Category[0], Lat: Picked?.Lat ?? null, Lng: Picked?.Lng ?? null } as IssueInput & { CommunityId: string }), { Success: T("Reported. Your administrators were told."), IsInline: true });
		if (!Outcome.Ok) return;
		SetIsLeaving(true);
		Router.push(`/issues/${Outcome.Data.Id}`);
	};
	const Center = Props.Centers[CommunityId];
	return (
		<form onSubmit={Submit} noValidate className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
			<div className="space-y-6">
				<Field Label={T("What is it about?")} Error={ErrorFor("Category") && T("Choose a category.")}>
					<Choices Label={T("What is it about?")} Selected={Category} OnChange={SetCategory} Options={Object.entries(IssueCategories).map(([Value, Label]) => {
						const Icon = IssueIcons[Value as keyof typeof IssueCategories];
						return { Value, Label: T(Label), Icon: <Icon aria-hidden /> };
					})} />
				</Field>
				<Field Label={T("What is wrong?")} Error={ErrorFor("Title")}><Input maxLength={100} value={Title} onChange={(Event) => SetTitle(Event.target.value)} placeholder={T("The lamp by the playground does not work")} /></Field>
				<Field Label={T("Where is it?")} Error={ErrorFor("Location")}><Input maxLength={120} value={Location} onChange={(Event) => SetLocation(Event.target.value)} placeholder={T("Path between the school and the tram stop")} /></Field>
				{Matches.length > 0 && (
					<Notice Tone="amber" Title={T("Is it one of these?")}>
						<p>{T("Already reported nearby. Adding a comment there helps more than a second report.")}</p>
						<ul className="mt-2 divide-y divide-ink/10">{Matches.map((Row) => <li key={Row.Id}><Link href={`/issues/${Row.Id}`} target="_blank" className="block py-2 hover:underline"><span lang={LangOf(Row.Title, T.Language)} className="font-medium">{Row.Title}</span><span lang={LangOf(Row.Location, T.Language)} className="block text-muted">{Row.Location} · {T(IssueStatuses[Row.Status])}</span></Link></li>)}</ul>
					</Notice>
				)}
				<Field Label={T("More about it")} IsOptional={T("optional")} Error={ErrorFor("Description")}><Textarea name="Description" maxLength={3000} placeholder={T("Since when, how serious it is, a lamp or container number")} /></Field>
				<ImagePicker Label={T("Photos")} Value={MediaIds} OnChange={SetMediaIds} Limit={4} Hint={T("Please keep faces and license plates out of the picture.")} />
				<CommunityField Communities={Props.Communities} Value={CommunityId} OnChange={(Id) => { SetCommunityId(Id); SetPicked(null); }} />
			</div>
			<div className="lg:sticky lg:top-6 lg:self-start">
				<p className="mb-2 flex items-center justify-between gap-2 text-sm font-medium"><span>{T("Mark it on the map")} <span className="font-normal text-muted">({T("optional")})</span></span>{Picked && <button type="button" onClick={() => SetPicked(null)} className="min-h-8 rounded-sm px-1 text-muted underline underline-offset-2 hover:text-ink">{T("Remove the mark")}</button>}</p>
				<MapView key={CommunityId} Points={[]} Center={Center ? { ...Center, Zoom: 15 } : undefined} Picked={Picked} OnPick={SetPicked} className="h-72 lg:h-[440px]" />
				<p className="mt-2 flex items-start gap-1.5 text-sm text-muted"><MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />{T("Tap the place. We save it to about 100 meters.")}</p>
			</div>
			<div className="space-y-3 lg:col-span-2">
				{Failure && Failure.Field !== "Category" && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
				<Button type="submit" Kind="primary" Size="lg" disabled={HasLimit(Props.Communities, CommunityId)} IsLoading={IsWorking || IsLeaving}>{T("Send report")}</Button>
			</div>
		</form>
	);
}
