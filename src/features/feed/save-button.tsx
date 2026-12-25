"use client";

import { Bookmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/client";
import { Button, IconButton } from "@/ui/button";
import { useAction, useToast } from "@/ui/toast";

import { ToggleSave } from "./actions";

export function SaveButton(Props: { Target: { PostId: string } | { EventId: string } | { ListingId: string } | { BusinessId: string }; IsSaved: boolean; IsIconOnly?: boolean }) {
	const T = useT();
	const Router = useRouter();
	const ShowToast = useToast();
	const { Run, IsWorking } = useAction();
	const [IsOn, SetIsOn] = useState(Props.IsSaved);
	useEffect(() => SetIsOn(Props.IsSaved), [Props.IsSaved]);
	const Toggle = async () => {
		if (IsWorking) return;
		SetIsOn(!IsOn);
		const Outcome = await Run(() => ToggleSave(Props.Target, !IsOn), IsOn ? { Success: T("Removed from Saved") } : undefined);
		if (!Outcome.Ok) return SetIsOn(IsOn);
		if (!IsOn) ShowToast(T("Saved"), { Action: { Label: T("Show saved"), OnSelect: () => Router.push("/saved") } });
	};
	const Icon = <Bookmark aria-hidden className={IsOn ? "fill-brand text-brand" : undefined} />;
	if (Props.IsIconOnly) return <IconButton Label={IsOn ? T("Remove from saved") : T("Save for later")} aria-pressed={IsOn} onClick={Toggle}>{Icon}</IconButton>;
	return <Button aria-pressed={IsOn} Icon={Icon} onClick={Toggle}>{IsOn ? T("Saved") : T("Save")}</Button>;
}
