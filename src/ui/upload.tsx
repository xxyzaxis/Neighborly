"use client";

import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { useId, useState } from "react";

import { useT } from "@/i18n/client";

import { Cx } from "./cx";
import { MediaUrl } from "./display";
import { useToast } from "./toast";

async function Lighten(File: File) {
	if (File.size < 400_000 && File.type === "image/webp") return File;
	try {
		const Picture = await createImageBitmap(File, { imageOrientation: "from-image" });
		const Scale = Math.min(1, 1600 / Math.max(Picture.width, Picture.height));
		const Canvas = document.createElement("canvas");
		Canvas.width = Math.round(Picture.width * Scale);
		Canvas.height = Math.round(Picture.height * Scale);
		Canvas.getContext("2d")!.drawImage(Picture, 0, 0, Canvas.width, Canvas.height);
		Picture.close();
		const Body = await new Promise<Blob | null>((Resolve) => Canvas.toBlob(Resolve, "image/jpeg", 0.88));
		return Body ? new globalThis.File([Body], File.name, { type: Body.type }) : File;
	} catch {
		return File;
	}
}

export function useUpload(IsInline = false) {
	const T = useT();
	const ShowToast = useToast();
	const [Pending, SetPending] = useState(0);
	const [Problems, SetProblems] = useState<string[]>([]);
	const Upload = async (Files: File[]) => {
		const Ids: string[] = [];
		SetPending(Files.length);
		SetProblems([]);
		for (const Item of Files) {
			const Body = new FormData();
			Body.set("file", process.env.NEXT_PUBLIC_LIGHT_UPLOADS === "true" ? await Lighten(Item) : Item);
			const Outcome = await fetch("/api/media", { method: "POST", body: Body }).then((Response) => Response.json()).catch(() => ({ Ok: false, Error: T("Could not upload the image. Check your connection and try again.") }));
			if (Outcome.Ok) Ids.push(Outcome.Data.Id);
			else if (IsInline) SetProblems((Known) => [...Known, `${Item.name}: ${Outcome.Error}`]);
			else ShowToast(`${Item.name}: ${Outcome.Error}`, { Kind: "error" });
			SetPending((Count) => Count - 1);
		}
		SetPending(0);
		return Ids;
	};
	return { Upload, Pending, Problems };
}

export function ImagePicker(Props: { Label: string; Value: string[]; OnChange: (Next: string[]) => void; Limit: number; Hint?: string }) {
	const T = useT();
	const Id = useId();
	const { Upload, Pending, Problems } = useUpload(true);
	const ShowToast = useToast();
	const Room = Props.Limit - Props.Value.length;
	return (
		<fieldset>
			<legend className="mb-1.5 text-sm font-medium">{Props.Label}</legend>
			<ul className="flex flex-wrap gap-2">
				{Props.Value.map((MediaId, Position) => (
					<li key={MediaId} className="relative">
						<img src={MediaUrl(MediaId, 160)} alt={T("Photo {n}", { n: Position + 1 })} className="size-24 rounded-md bg-sunken object-cover" />
						<button type="button" aria-label={T("Remove photo {n}", { n: Position + 1 })} onClick={() => Props.OnChange(Props.Value.filter((Item) => Item !== MediaId))} className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-ink/80 text-canvas hover:bg-ink"><X className="size-3.5" /></button>
					</li>
				))}
				{Array.from({ length: Pending }, (_Unused, Position) => <li key={`pending-${Position}`} className="flex size-24 items-center justify-center rounded-md bg-sunken text-muted"><LoaderCircle className="size-5 animate-spin" aria-label={T("Uploading")} /></li>)}
				{Room - Pending > 0 && (
					<li>
						<label htmlFor={Id} className={Cx("flex size-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong/70 text-xs font-medium text-muted hover:bg-hover hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-brand")}>
							<ImagePlus className="size-5" aria-hidden />
							{T("Add photo")}
							<input id={Id} type="file" accept="image/*" multiple={Props.Limit > 1} className="sr-only" onChange={async (Event) => {
								const Chosen = [...(Event.target.files ?? [])];
								const Files = Chosen.slice(0, Room);
								if (Chosen.length > Room) ShowToast(T.Count(Chosen.length - Room, "{n} photo was left out. There is room for {total} in all.", "{n} photos were left out. There is room for {total} in all.", { total: Props.Limit }), { Kind: "error" });
								Event.target.value = "";
								const Added = await Upload(Files);
								if (Added.length > 0) Props.OnChange([...Props.Value, ...Added]);
							}} />
						</label>
					</li>
				)}
			</ul>
			{Problems.length > 0 && <ul role="alert" className="mt-1.5 text-sm text-danger">{Problems.map((Item) => <li key={Item} className="wrap-anywhere">{Item}</li>)}</ul>}
			{Props.Hint && <p className="mt-1.5 text-sm text-muted">{Props.Hint}</p>}
		</fieldset>
	);
}
