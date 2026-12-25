import { Building2, Landmark, Trees, Users } from "lucide-react";

import type { Translate } from "@/i18n";

export type Kind = "neighborhood" | "building" | "group" | "municipality";
export type Privacy = "public" | "private" | "invite";

export function KindIcon(Props: { Kind: Kind; className?: string }) {
	const Icon = { neighborhood: Trees, building: Building2, group: Users, municipality: Landmark }[Props.Kind];
	return <Icon className={Props.className} aria-hidden />;
}

export function PrivacyLabel(T: Translate, Value: Privacy) {
	return { public: T("Anyone can join"), private: T("Joining needs approval"), invite: T("By invitation only") }[Value];
}

export function VerifiedLabel(T: Translate, Method: string | null) {
	return { invitation: T("Verified by an invitation"), email_domain: T("Verified by email address"), manual: T("Verified by an administrator"), founder: T("Started this community") }[Method ?? ""] ?? T("Verified resident");
}

export function HomeLabel(T: Translate, Home: { Flat: string; Entrance: string }) {
	return [Home.Entrance && T("Entrance {name}", { name: Home.Entrance }), Home.Flat && T("Flat {name}", { name: Home.Flat })].filter(Boolean).join(", ");
}

export function FormatDistance(T: Translate, Distance: number) {
	return Distance < 1.5 ? T("In your area") : T("{n} km away", { n: Math.round(Distance) });
}
