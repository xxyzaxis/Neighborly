"use client";

import { createContext, use, useContext, useMemo, type ReactNode } from "react";

import { BuildT, type Language, type Translate } from "./core";

const English: Record<string, string> = {};
const Context = createContext<Translate>(BuildT("en", English));
let Loading: Promise<Record<string, string>> | null = null;

function TellOfWait() {
	const Note = document.createElement("div");
	Note.setAttribute("role", "status");
	Note.textContent = "Stránka sa ešte načítava, tlačidlá zatiaľ nereagujú. Ak to trvá dlho, skontrolujte pripojenie a obnovte stránku.";
	Note.style.cssText = "position:fixed;inset:auto 1rem calc(var(--bottom-bar) + 1rem);z-index:60;margin:auto;max-width:28rem;border-radius:8px;padding:0.75rem 1rem;background:var(--ink);color:var(--canvas)";
	const Timer = setTimeout(() => document.body.append(Note), 4000);
	return () => {
		clearTimeout(Timer);
		Note.remove();
	};
}

async function LoadSlovak(Attempt = 0): Promise<Record<string, string>> {
	try {
		return (await import("./sk")).Slovak;
	} catch (Caught) {
		if (Attempt >= 3) {
			Loading = null;
			throw Caught;
		}
		await new Promise((Resolve) => setTimeout(Resolve, 1000 * 2 ** Attempt));
		return LoadSlovak(Attempt + 1);
	}
}

if (typeof document !== "undefined" && document.documentElement.lang === "sk") {
	Loading = LoadSlovak();
	const Done = TellOfWait();
	Loading.then(Done, () => null);
}

export function LanguageProvider(Props: { Language: Language; children: ReactNode }) {
	const Dictionary = Props.Language === "sk" ? use((Loading ??= LoadSlovak())) : English;
	const T = useMemo(() => BuildT(Props.Language, Dictionary), [Props.Language, Dictionary]);
	return <Context value={T}>{Props.children}</Context>;
}

export function useT() {
	return useContext(Context);
}
