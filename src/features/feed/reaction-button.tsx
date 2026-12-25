"use client";

import { HandHeart, Heart, ThumbsUp, UsersRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { useAction } from "@/ui/toast";

import { React } from "./actions";
import { ReactionKinds, type ReactionKind } from "./text";
import type { PostView } from "./types";

const Icons = { like: ThumbsUp, thanks: Heart, same: UsersRound, support: HandHeart };
const Tones = { like: "text-brand", thanks: "text-clay", same: "text-sky", support: "text-plum" };

export function ReactionButton(Props: { Post: PostView; IsDisabled?: boolean }) {
	const T = useT();
	const { Run } = useAction();
	const Root = useRef<HTMLDivElement>(null);
	const [Mine, SetMine] = useState(Props.Post.MyReaction);
	const [IsOpen, SetIsOpen] = useState(false);
	useEffect(() => SetMine(Props.Post.MyReaction), [Props.Post.MyReaction]);
	useEffect(() => {
		if (!IsOpen) return;
		const Outside = (Event: PointerEvent) => !Root.current?.contains(Event.target as Node) && SetIsOpen(false);
		const OnKey = (Event: KeyboardEvent) => Event.key === "Escape" && SetIsOpen(false);
		document.addEventListener("pointerdown", Outside);
		document.addEventListener("keydown", OnKey);
		return () => {
			document.removeEventListener("pointerdown", Outside);
			document.removeEventListener("keydown", OnKey);
		};
	}, [IsOpen]);
	const Others = Props.Post.Reactions.map((Row) => ({ ...Row, Count: Row.Count - (Row.Kind === Props.Post.MyReaction ? 1 : 0) }));
	const Total = Others.reduce((Sum, Row) => Sum + Row.Count, 0) + (Mine ? 1 : 0);
	const Shown = (Object.keys(ReactionKinds) as ReactionKind[]).filter((Kind) => Kind !== Mine && Others.some((Row) => Row.Kind === Kind && Row.Count > 0)).slice(0, 2);
	const Choose = async (Kind: ReactionKind | null) => {
		const Before = Mine;
		SetMine(Kind);
		const Outcome = await Run(() => React(Props.Post.Id, Kind));
		if (!Outcome.Ok) SetMine(Before);
	};
	const Current = Mine ?? "like";
	const Icon = Icons[Current];
	return (
		<div ref={Root} className="relative" onBlur={(Event) => !Event.currentTarget.contains(Event.relatedTarget) && Event.relatedTarget && SetIsOpen(false)}>
			<button
				type="button"
				disabled={Props.IsDisabled}
				aria-expanded={IsOpen}
				aria-label={[Total > 0 && T.Count(Total, "{n} reaction", "{n} reactions"), Mine ? T("Your reaction: {name}. Change it", { name: T(ReactionKinds[Mine]) }) : T("Like, or choose another reaction")].filter(Boolean).join(". ")}
				onClick={() => {
					if (!Mine) void Choose("like");
					SetIsOpen(!IsOpen);
				}}
				className={Cx("flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors hover:bg-hover disabled:pointer-events-none pointer-coarse:h-11", Mine ? Tones[Mine] : "text-muted hover:text-ink")}
			>
				<Icon className={Cx("size-[18px]", Mine && "fill-current/20")} aria-hidden />
				{Shown.map((Kind) => {
					const Other = Icons[Kind];
					return Kind === Current ? null : <Other key={Kind} className={Cx("-ml-0.5 size-3.5", Tones[Kind])} aria-hidden />;
				})}
				{Total > 0 && <span className="tabular-nums">{Total}</span>}
			</button>
			{IsOpen && (
				<div role="group" aria-label={T("Choose a reaction")} className="absolute bottom-full left-0 z-20 mb-1 flex animate-rise gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-float">
					{(Object.keys(ReactionKinds) as ReactionKind[]).map((Kind) => {
						const Option = Icons[Kind];
						return (
							<button key={Kind} type="button" aria-pressed={Mine === Kind} onClick={() => { void Choose(Kind); SetIsOpen(false); }} className={Cx("flex w-[min(4rem,18vw)] flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] leading-tight font-medium hover:bg-hover", Mine === Kind ? "bg-hover" : "text-muted")}>
								<Option className={Cx("size-5", Tones[Kind])} aria-hidden />
								{T(ReactionKinds[Kind])}
							</button>
						);
					})}
					<button type="button" aria-label={T("Remove reaction")} title={T("Remove reaction")} onClick={() => { void Choose(null); SetIsOpen(false); }} className="flex w-10 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"><X className="size-4" aria-hidden /></button>
				</div>
			)}
		</div>
	);
}
