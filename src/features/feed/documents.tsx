"use client";

import { FileText, LoaderCircle, Paperclip, X } from "lucide-react";
import { useId, useState } from "react";

import type { Translate } from "@/i18n";
import { useT } from "@/i18n/client";
import { IconButton } from "@/ui/button";

type Document = { Id: string; Name: string; Bytes: number };

function SizeOf(T: Translate, Bytes: number) {
	const Megabytes = Bytes / 1_048_576;
	return Megabytes >= 0.1 ? `${Megabytes.toLocaleString(T.Language, { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(Bytes / 1024))} kB`;
}

export function Documents(Props: { Items: Document[]; IsPreview?: boolean }) {
	const T = useT();
	if (Props.Items.length === 0) return null;
	return (
		<ul aria-label={T("Documents")} className="divide-y divide-line rounded-lg border border-line bg-surface">
			{Props.Items.map((Item) => {
				const Content = <><FileText className="size-5 shrink-0 text-muted" aria-hidden /><span className="min-w-0 flex-1 truncate font-medium">{Item.Name}</span><span className="shrink-0 text-sm text-muted">PDF, {SizeOf(T, Item.Bytes)}</span></>;
				return <li key={Item.Id}>{Props.IsPreview ? <span className="flex min-h-11 items-center gap-3 px-3.5">{Content}</span> : <a href={`/api/documents/${Item.Id}`} download={Item.Name} className="flex min-h-11 items-center gap-3 px-3.5 hover:bg-hover">{Content}</a>}</li>;
			})}
		</ul>
	);
}

export function DocumentPicker(Props: { Value: Document[]; OnChange: (Next: Document[]) => void; Limit: number }) {
	const T = useT();
	const Id = useId();
	const [Pending, SetPending] = useState(0);
	const [Problems, SetProblems] = useState<string[]>([]);
	const Room = Props.Limit - Props.Value.length;
	const Upload = async (Files: File[]) => {
		const Added: Document[] = [];
		SetProblems(Files.length > Room ? [T("You can add up to {n} documents.", { n: Props.Limit })] : []);
		const Accepted = Files.slice(0, Room);
		SetPending(Accepted.length);
		for (const Item of Accepted) {
			const Body = new FormData();
			Body.set("file", Item);
			const Outcome = Item.size > 10 * 1024 * 1024
				? { Ok: false, Error: T("That document is larger than 10 MB. Choose a smaller one.") }
				: await fetch("/api/documents", { method: "POST", body: Body }).then((Response) => Response.json()).catch(() => ({ Ok: false, Error: T("Could not upload the document. Check your connection and try again.") }));
			if (Outcome.Ok) Added.push(Outcome.Data);
			else SetProblems((Known) => [...Known, `${Item.name}: ${Outcome.Error}`]);
			SetPending((Count) => Count - 1);
		}
		if (Added.length > 0) Props.OnChange([...Props.Value, ...Added]);
	};
	return (
		<fieldset>
			<legend className="mb-1.5 text-sm font-medium">{T("Documents")}</legend>
			{Props.Value.length > 0 && (
				<ul className="mb-2 divide-y divide-line rounded-lg border border-line bg-surface">
					{Props.Value.map((Item) => <li key={Item.Id} className="flex min-h-11 items-center gap-3 pl-3.5"><FileText className="size-5 shrink-0 text-muted" aria-hidden /><span className="min-w-0 flex-1 truncate">{Item.Name}</span><span className="shrink-0 text-sm text-muted">{SizeOf(T, Item.Bytes)}</span><IconButton Label={T("Remove {name}", { name: Item.Name })} onClick={() => Props.OnChange(Props.Value.filter((Other) => Other.Id !== Item.Id))}><X /></IconButton></li>)}
				</ul>
			)}
			{Pending > 0 && <p role="status" className="flex min-h-10 items-center gap-2 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden />{T("Uploading")}</p>}
			{Room > 0 && Pending === 0 && (
				<label htmlFor={Id} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-line bg-surface px-4 text-sm font-medium hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-brand pointer-coarse:h-11">
					<Paperclip className="size-4" aria-hidden />{T("Add PDF")}
					<input id={Id} type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={(Event) => {
						const Files = [...(Event.target.files ?? [])];
						Event.target.value = "";
						void Upload(Files);
					}} />
				</label>
			)}
			<p className="mt-1.5 text-sm text-muted">{T("Minutes, statements, or tenders. PDF up to 10 MB each. Only people who can read the post can download them.")}</p>
			{Problems.length > 0 && <ul role="alert" className="mt-1.5 text-sm text-danger">{Problems.map((Item) => <li key={Item} className="wrap-anywhere">{Item}</li>)}</ul>}
		</fieldset>
	);
}
