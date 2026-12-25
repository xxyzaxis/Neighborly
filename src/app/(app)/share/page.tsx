import type { Metadata } from "next";

import { ComposePage } from "@/features/feed/compose-page";
import { GetT } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
	return { title: (await GetT())("Write a post") };
}

export default async function SharePage(Props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
	const Params = await Props.searchParams;
	const Read = (Name: string) => (typeof Params[Name] === "string" ? Params[Name].trim() : "");
	const Title = Read("title");
	const Text = Read("text");
	const IsTitleShort = Title.length <= 140;
	return <ComposePage Params={{}} Shared={{ Title: IsTitleShort ? Title : "", Body: (IsTitleShort ? Text : `${Title}\n\n${Text}`).trim().slice(0, 8000), Files: Math.min(8, Math.max(0, Math.floor(Number(Read("files"))) || 0)) }} />;
}
