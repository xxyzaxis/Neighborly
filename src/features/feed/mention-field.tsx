"use client";

import { useId, useRef, useState, type ComponentProps } from "react";

import { useT } from "@/i18n/client";
import { Cx } from "@/ui/cx";
import { Avatar } from "@/ui/display";
import { Textarea } from "@/ui/form";

import { FindMembers } from "./actions";
import type { Person } from "./types";

export function MentionField({ CommunityId, Value, OnChange, onKeyDown, className, ...Rest }: { CommunityId: string; Value: string; OnChange: (Next: string) => void } & Omit<ComponentProps<"textarea">, "value" | "onChange">) {
	const T = useT();
	const Id = useId();
	const [People, SetPeople] = useState<Person[]>([]);
	const [Active, SetActive] = useState(0);
	const [Start, SetStart] = useState(-1);
	const Latest = useRef("");
	const Element = useRef<HTMLTextAreaElement | null>(null);
	const Close = () => {
		Latest.current = "";
		SetPeople([]);
	};
	const Track = async (Field: HTMLTextAreaElement) => {
		Element.current = Field;
		const Before = Field.value.slice(0, Field.selectionStart);
		const Match = /(?:^|\s)@(\p{L}[\p{L}'’-]*(?: \p{L}*)?)$/u.exec(Before);
		if (!Match || !CommunityId) return Close();
		const Wanted = Match[1]!;
		if (Latest.current === Wanted) return;
		Latest.current = Wanted;
		await new Promise((Done) => setTimeout(Done, 150));
		if (Latest.current !== Wanted) return;
		const Outcome = await FindMembers(CommunityId, Wanted).catch(() => null);
		if (Latest.current !== Wanted) return;
		SetStart(Before.length - Wanted.length);
		SetActive(0);
		SetPeople(Outcome?.Ok ? Outcome.Data : []);
	};
	const Pick = (Person: Person) => {
		const Field = Element.current;
		if (!Field) return;
		const Head = `${Value.slice(0, Start)}${Person.Name} `;
		const Next = Head + Value.slice(Field.selectionStart).replace(/^ /, "");
		OnChange(Next);
		Close();
		requestAnimationFrame(() => {
			Field.focus();
			Field.setSelectionRange(Head.length, Head.length);
		});
	};
	return (
		<span className="relative block">
			<Textarea
				{...Rest}
				className={className}
				value={Value}
				aria-autocomplete="list"
				aria-controls={People.length > 0 ? Id : undefined}
				aria-activedescendant={People.length > 0 ? `${Id}-${Active}` : undefined}
				onChange={(Event) => {
					OnChange(Event.target.value);
					void Track(Event.target);
				}}
				onBlur={() => setTimeout(Close, 150)}
				onKeyDown={(Event) => {
					if (People.length > 0) {
						if (Event.key === "ArrowDown" || Event.key === "ArrowUp") {
							Event.preventDefault();
							SetActive((Active + (Event.key === "ArrowDown" ? 1 : -1) + People.length) % People.length);
							return;
						}
						if ((Event.key === "Enter" && !Event.metaKey && !Event.ctrlKey) || Event.key === "Tab") {
							Event.preventDefault();
							Pick(People[Active]!);
							return;
						}
						if (Event.key === "Escape") {
							Event.preventDefault();
							Event.stopPropagation();
							Close();
							return;
						}
					}
					onKeyDown?.(Event);
				}}
			/>
			{People.length > 0 && (
				<ul id={Id} ref={(List) => List?.scrollIntoView({ block: "nearest" })} role="listbox" aria-label={T("Mention a neighbor")} className="absolute scroll-mb-24 top-full left-0 z-30 mt-1 w-72 max-w-full animate-rise rounded-lg border border-line bg-surface p-1 shadow-float">
					{People.map((Person, Position) => (
						<li key={Person.Id} id={`${Id}-${Position}`} role="option" aria-selected={Position === Active} onPointerDown={(Event) => { Event.preventDefault(); Pick(Person); }} className={Cx("flex min-h-10 cursor-pointer items-center gap-2.5 rounded-sm px-2 text-sm pointer-coarse:min-h-11", Position === Active && "bg-hover")}>
							<Avatar Name={Person.Name} Image={Person.Image} Size="xs" />
							<span className="truncate">{Person.Name}</span>
						</li>
					))}
				</ul>
			)}
		</span>
	);
}
