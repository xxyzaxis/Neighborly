"use client";

import { Camera } from "lucide-react";
import { useId } from "react";

import { useT } from "@/i18n/client";
import { Button } from "@/ui/button";
import { Avatar } from "@/ui/display";
import { useAction, useToast } from "@/ui/toast";
import { useUpload } from "@/ui/upload";

import { SavePhoto } from "./actions";

export function PhotoField(Props: { Name: string; Value: string | null; OnChange: (Id: string | null) => void }) {
	const T = useT();
	const Id = useId();
	const { Upload, Pending } = useUpload();
	const { Run, IsWorking } = useAction();
	const ShowToast = useToast();
	const Keep = async (Next: string | null) => {
		const Before = Props.Value;
		if (!(await Run(() => SavePhoto(Next))).Ok) return;
		Props.OnChange(Next);
		const Undo = async () => {
			if (!(await Run(() => SavePhoto(Before), { Success: T("Back to how it was") })).Ok) return;
			Props.OnChange(Before);
		};
		ShowToast(Next ? T("Photo saved") : T("Photo removed"), Before?.includes("/") ? undefined : { Action: { Label: T("Undo"), OnSelect: Undo } });
	};
	return (
		<div className="flex items-center gap-4">
			<Avatar Name={Props.Name || "?"} Image={Props.Value} Size="xl" className={Pending > 0 ? "animate-pulse" : undefined} />
			<div>
				<div className="flex flex-wrap items-center gap-1">
					<label htmlFor={Id} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-line bg-surface px-4 font-medium hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-brand pointer-coarse:h-11 [&_svg]:size-4">
						<Camera aria-hidden />
						{Pending > 0 ? T("Uploading") : Props.Value ? T("Change photo") : T("Add photo")}
						<input id={Id} type="file" accept="image/*" className="sr-only" disabled={Pending > 0 || IsWorking} onChange={async (Event) => {
							const Chosen = Event.target.files?.[0];
							Event.target.value = "";
							if (!Chosen) return;
							const [Added] = await Upload([Chosen]);
							if (Added) await Keep(Added);
						}} />
					</label>
					{Props.Value && <Button Kind="ghost" IsLoading={IsWorking} onClick={() => Keep(null)}>{T("Remove")}</Button>}
				</div>
				<p className="mt-1.5 text-sm text-muted">{T("A face helps neighbors recognize you. Optional.")}</p>
			</div>
		</div>
	);
}
