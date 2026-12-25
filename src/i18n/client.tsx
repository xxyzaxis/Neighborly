"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { MakeT, type Language, type Translate } from ".";

const Context = createContext<Translate>(MakeT("en"));

export function LanguageProvider(Props: { Language: Language; children: ReactNode }) {
	const T = useMemo(() => MakeT(Props.Language), [Props.Language]);
	return <Context value={T}>{Props.children}</Context>;
}

export function useT() {
	return useContext(Context);
}
