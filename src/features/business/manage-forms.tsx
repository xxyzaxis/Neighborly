"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConflictNotice, useBase } from "@/features/editing/conflict";
import { useT } from "@/i18n/client";
import { Button, IconButton } from "@/ui/button";
import { ConfirmDialog } from "@/ui/dialog";
import { MediaUrl } from "@/ui/display";
import { Field, Input, Select, Textarea } from "@/ui/form";
import { useAction } from "@/ui/toast";
import { ImagePicker } from "@/ui/upload";

import { AddClaimDocument, AddUpdate, DeleteUpdate, SavePhotos, SaveServices, StopSponsorship, SubmitClaim, SubmitSponsorship, WithdrawClaim, WithdrawSponsorship } from "./actions";

export function PhotosForm(Props: { BusinessId: string; LogoId: string | null; CoverId: string | null; GalleryIds: string[]; Limit: number }) {
	const T = useT();
	const [LogoId, SetLogoId] = useState(Props.LogoId);
	const [CoverId, SetCoverId] = useState(Props.CoverId);
	const [GalleryIds, SetGalleryIds] = useState(Props.GalleryIds);
	const Mine = { LogoId, CoverId, GalleryIds };
	const Saved = useBase({ LogoId: Props.LogoId, CoverId: Props.CoverId, GalleryIds: Props.GalleryIds });
	const { Run, IsWorking } = useAction();
	return (
		<div className="space-y-6">
			<ImagePicker Label={T("Cover photo")} Hint={T("Wide photos work best.")} Limit={1} Value={CoverId ? [CoverId] : []} OnChange={(Next) => SetCoverId(Next[0] ?? null)} />
			<ImagePicker Label={T("Logo")} Limit={1} Value={LogoId ? [LogoId] : []} OnChange={(Next) => SetLogoId(Next[0] ?? null)} />
			<ImagePicker Label={T("Gallery")} Hint={T("{n} of {total} photos used", { n: GalleryIds.length, total: Props.Limit })} Limit={Props.Limit} Value={GalleryIds} OnChange={SetGalleryIds} />
			<ConflictNotice Current={Saved.Conflict} Mine={Mine} OnKeep={Saved.Keep} Labels={{ CoverId: { Label: T("Cover photo") }, LogoId: { Label: T("Logo") }, GalleryIds: { Label: T("Gallery") } }} />
			<Button Kind="primary" IsLoading={IsWorking} onClick={async () => Saved.Check(await Run(() => SavePhotos(Props.BusinessId, Mine, Saved.Base), { Success: T("Photos saved") }), Mine)}>{T("Save photos")}</Button>
		</div>
	);
}

type Service = { Name: string; Description: string; PriceLabel: string };

export function ServicesForm(Props: { BusinessId: string; Initial: Service[]; Limit: number }) {
	const T = useT();
	const NextKey = useRef(Props.Initial.length);
	const [Rows, SetRows] = useState(() => Props.Initial.map((Item, Key) => ({ ...Item, Key })));
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Saved = useBase({ Services: Props.Initial });
	const Mine = Rows.map(({ Key: _Key, ...Row }) => Row);
	const Change = (Position: number, Changes: Partial<Service>) => SetRows((Before) => Before.map((Row, Index) => (Index === Position ? { ...Row, ...Changes } : Row)));
	const Move = (Position: number, By: number) => SetRows((Before) => {
		const Next = [...Before];
		[Next[Position], Next[Position + By]] = [Next[Position + By]!, Next[Position]!];
		return Next;
	});
	return (
		<form noValidate onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => SaveServices(Props.BusinessId, Mine, Saved.Base), { Success: T("Services saved"), IsInline: true });
			Saved.Check(Outcome, Outcome.Ok ? { Services: Outcome.Data } : undefined);
		}}>
			<ul className="divide-y divide-line border-t border-line">
				{Rows.map((Row, Position) => (
					<li key={Row.Key} className="flex gap-3 py-4">
						<div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_9rem]">
							<Field Label={T("Service")} Error={ErrorFor(`${Position}.Name`)}><Input value={Row.Name} maxLength={80} onChange={(Event) => Change(Position, { Name: Event.target.value })} /></Field>
							<Field Label={T("Price in euros")} IsOptional={T("optional")}><Input value={Row.PriceLabel} maxLength={40} placeholder={T("from €20")} onChange={(Event) => Change(Position, { PriceLabel: Event.target.value })} /></Field>
							<Field Label={T("Description")} IsOptional={T("optional")} className="sm:col-span-2"><Input value={Row.Description} maxLength={300} onChange={(Event) => Change(Position, { Description: Event.target.value })} /></Field>
						</div>
						<div className="flex flex-col pt-6">
							<IconButton Label={T("Move {name} up", { name: Row.Name || T("service") })} disabled={Position === 0} onClick={() => Move(Position, -1)}><ArrowUp /></IconButton>
							<IconButton Label={T("Move {name} down", { name: Row.Name || T("service") })} disabled={Position === Rows.length - 1} onClick={() => Move(Position, 1)}><ArrowDown /></IconButton>
							<IconButton Label={T("Remove {name}", { name: Row.Name || T("service") })} onClick={() => SetRows((Before) => Before.filter((_Row, Index) => Index !== Position))}><Trash2 /></IconButton>
						</div>
					</li>
				))}
				{Rows.length === 0 && <li className="py-6 text-muted">{T("List what you do and what it costs. It answers the first question most people have.")}</li>}
			</ul>
			<ConflictNotice Current={Saved.Conflict} Mine={{ Services: Mine }} OnKeep={Saved.Keep} Labels={{ Services: { Label: T("Services"), Show: (Value) => (Value as Service[]).map((Item) => [Item.Name, Item.PriceLabel].filter(Boolean).join(", ")).join("\n") } }} />
			{Failure && !Saved.Conflict && <p role="alert" className="mb-3 text-sm text-danger">{Failure.Error}</p>}
			<div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
				<Button Icon={<Plus />} disabled={Rows.length >= Props.Limit} onClick={() => SetRows((Before) => [...Before, { Key: NextKey.current++, Name: "", Description: "", PriceLabel: "" }])}>{T("Add service")}</Button>
				<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Save services")}</Button>
				<span className="text-sm text-muted">{T("{n} of {total} used", { n: Rows.length, total: Props.Limit })}</span>
			</div>
		</form>
	);
}

export function UpdateForm(Props: { BusinessId: string }) {
	const T = useT();
	const [Body, SetBody] = useState("");
	const { Run, IsWorking, Failure } = useAction();
	return (
		<form noValidate onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => AddUpdate(Props.BusinessId, Body), { Success: T("Update published"), IsInline: true });
			if (Outcome.Ok) SetBody("");
		}}>
			<Field Label={T("What is new?")} Hint={T("Changed hours, a new product, a free table on Friday. It appears on your page and for two weeks to people within about 15 km, in Discover and the directory. It is labeled, shown a few times a day at most, and people can hide it.")} Error={Failure?.Error}><Textarea value={Body} maxLength={600} rows={3} onChange={(Event) => SetBody(Event.target.value)} /></Field>
			<Button type="submit" Kind="primary" className="mt-3" IsLoading={IsWorking}>{T("Publish update")}</Button>
		</form>
	);
}

export function DeleteUpdateButton(Props: { BusinessId: string; UpdateId: string }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const { Run } = useAction();
	return (
		<>
			<IconButton Label={T("Delete update")} onClick={() => SetIsOpen(true)}><Trash2 /></IconButton>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Delete this update?")} Description={T("It disappears from your page.")} ConfirmLabel={T("Delete")} IsDangerous OnConfirm={() => Run(() => DeleteUpdate(Props.BusinessId, Props.UpdateId), { Success: T("Update deleted") })} />
		</>
	);
}

export function ClaimForm(Props: { BusinessId: string; Slug: string }) {
	const T = useT();
	const Router = useRouter();
	const [Evidence, SetEvidence] = useState("");
	const [Documents, SetDocuments] = useState<string[]>([]);
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	return (
		<form noValidate className="space-y-5" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => SubmitClaim(Props.BusinessId, { Evidence, DocumentId: Documents[0] ?? null }), { Success: T("Sent. We will let you know."), IsInline: true });
			if (Outcome.Ok) Router.push(`/directory/${Props.Slug}`);
		}}>
			<Field Label={T("How are you connected to the business?")} Hint={T("Your role, the registration number, or a public page that names you.")} Error={ErrorFor("Evidence")}><Textarea value={Evidence} rows={5} maxLength={1500} onChange={(Event) => SetEvidence(Event.target.value)} /></Field>
			<ImagePicker Label={T("Photo of a document (optional)")} Limit={1} Value={Documents} OnChange={SetDocuments} Hint={T("For example a trade license. Cover personal numbers. Only our verification team can open it, and we delete it after the decision.")} />
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Send request")}</Button>
		</form>
	);
}

export function SponsorshipForm(Props: { BusinessId: string; Name: string; MediaId: string | null; Communities: { Id: string; Name: string; Members: number }[]; Today: string }) {
	const T = useT();
	const [Values, SetValues] = useState({ CommunityId: Props.Communities[0]?.Id ?? "", Title: "", Body: "", StartsOn: Props.Today, Weeks: 2 });
	const { Run, IsWorking, Failure, ErrorFor } = useAction();
	const Set = (Changes: Partial<typeof Values>) => SetValues((Before) => ({ ...Before, ...Changes }));
	return (
		<form noValidate className="space-y-5" onSubmit={async (Event) => {
			Event.preventDefault();
			const Outcome = await Run(() => SubmitSponsorship(Props.BusinessId, Values), { Success: T("Sent for approval"), IsInline: true });
			if (Outcome.Ok) Set({ Title: "", Body: "" });
		}}>
			<Field Label={T("Community")} Error={ErrorFor("CommunityId")}>
				<Select value={Values.CommunityId} onChange={(Event) => Set({ CommunityId: Event.target.value })}>{Props.Communities.map((Item) => <option key={Item.Id} value={Item.Id}>{`${Item.Name} (${T.Count(Item.Members, "{n} member", "{n} members")})`}</option>)}</Select>
			</Field>
			<Field Label={T("Headline")} Error={ErrorFor("Title")}><Input value={Values.Title} maxLength={60} onChange={(Event) => Set({ Title: Event.target.value })} /></Field>
			<Field Label={T("Text")} IsOptional={T("optional")} Hint={`${Values.Body.length}/140`} Error={ErrorFor("Body")}><Textarea rows={2} className="min-h-16" value={Values.Body} maxLength={140} onChange={(Event) => Set({ Body: Event.target.value })} /></Field>
			<div className="grid grid-cols-2 gap-4">
				<Field Label={T("Starts")} Error={ErrorFor("StartsOn")}><Input type="date" min={Props.Today} value={Values.StartsOn} onChange={(Event) => Set({ StartsOn: Event.target.value })} /></Field>
				<Field Label={T("Length")}><Select value={Values.Weeks} onChange={(Event) => Set({ Weeks: Number(Event.target.value) })}>{[1, 2, 4, 8, 12].map((Weeks) => <option key={Weeks} value={Weeks}>{T.Count(Weeks, "{n} week", "{n} weeks")}</option>)}</Select></Field>
			</div>
			<div>
				<p className="mb-1.5 text-sm font-medium">{T("Preview")}</p>
				<div className="rounded-lg border border-line bg-surface p-4">
					<p className="mb-2 text-xs font-semibold text-muted">{T("Sponsored")}</p>
					<div className="flex gap-3">
						{Props.MediaId && <img src={MediaUrl(Props.MediaId, 160)} alt="" className="size-14 shrink-0 rounded-md bg-sunken object-cover" />}
						<div className="min-w-0"><p className={Values.Title ? "font-medium" : "font-medium text-muted"}>{Values.Title || T("Your headline")}</p>{Values.Body && <p className="mt-0.5 text-sm">{Values.Body}</p>}<p className="mt-0.5 text-sm text-muted">{Props.Name}</p></div>
					</div>
				</div>
			</div>
			{Failure && !Failure.Field && <p role="alert" className="text-sm text-danger">{Failure.Error}</p>}
			<Button type="submit" Kind="primary" IsLoading={IsWorking}>{T("Send for approval")}</Button>
		</form>
	);
}

export function WithdrawButton(Props: { Id: string; Title: string }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const { Run } = useAction();
	return (
		<>
			<Button Size="sm" Kind="ghost" onClick={() => SetIsOpen(true)}>{T("Withdraw")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Withdraw this sponsorship?")} Description={Props.Title} ConfirmLabel={T("Withdraw")} IsDangerous OnConfirm={() => Run(() => WithdrawSponsorship(Props.Id), { Success: T("Withdrawn") })} />
		</>
	);
}

export function StopButton(Props: { Id: string; Title: string }) {
	const T = useT();
	const [IsOpen, SetIsOpen] = useState(false);
	const { Run } = useAction();
	return (
		<>
			<Button Size="sm" onClick={() => SetIsOpen(true)}>{T("Stop now")}</Button>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Stop {title}?", { title: Props.Title })} Description={T("Nobody sees it from this moment, and it cannot be started again. If you already paid, write to support about the unused time.")} ConfirmLabel={T("Stop now")} CancelLabel={T("Keep it running")} IsDangerous OnConfirm={() => Run(() => StopSponsorship(Props.Id), { Success: T("Stopped") })} />
		</>
	);
}

export function WaitingClaim(Props: { BusinessId: string; HasDocument: boolean }) {
	const T = useT();
	const [Documents, SetDocuments] = useState<string[]>([]);
	const [IsOpen, SetIsOpen] = useState(false);
	const { Run, IsWorking } = useAction();
	return (
		<div className="space-y-5">
			<ImagePicker Label={Props.HasDocument ? T("Replace the document") : T("Add a document")} Limit={1} Value={Documents} OnChange={SetDocuments} Hint={T("For example a trade license. Cover personal numbers. Only our verification team can open it, and we delete it after the decision.")} />
			<div className="flex flex-wrap gap-2">
				{Documents.length > 0 && <Button Kind="primary" IsLoading={IsWorking} onClick={async () => { if ((await Run(() => AddClaimDocument(Props.BusinessId, Documents[0]!), { Success: T("Document added") })).Ok) SetDocuments([]); }}>{T("Send the document")}</Button>}
				<Button onClick={() => SetIsOpen(true)}>{T("Withdraw request")}</Button>
			</div>
			<ConfirmDialog IsOpen={IsOpen} OnClose={() => SetIsOpen(false)} Title={T("Withdraw your request?")} Description={T("We delete the request and the document. You can ask again later.")} ConfirmLabel={T("Withdraw request")} CancelLabel={T("Keep it")} IsDangerous OnConfirm={() => Run(() => WithdrawClaim(Props.BusinessId), { Success: T("Withdrawn") })} />
		</div>
	);
}
