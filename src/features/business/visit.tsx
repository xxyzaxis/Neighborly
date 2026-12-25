"use client";

import { useEffect, type ComponentProps } from "react";

import { RecordVisit } from "./actions";

export function VisitCounter(Props: { BusinessId: string }) {
	useEffect(() => void RecordVisit(Props.BusinessId, "Views"), [Props.BusinessId]);
	return null;
}

export function TrackedLink({ BusinessId, Kind, ...Rest }: { BusinessId: string; Kind: "Contacts" | "Clicks" } & ComponentProps<"a">) {
	return <a {...Rest} onClick={() => void RecordVisit(BusinessId, Kind)} />;
}
