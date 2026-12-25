import type { Translate } from "@/i18n";

type Kind = "neighborhood" | "building" | "group";
export type Starter = { Category: "announcement" | "question" | "general"; Title: string; Body: string; IsOn: boolean };

export function SuggestRules(T: Translate, Kind: Kind) {
	const Shared = [T("Be kind. Disagree with ideas, not with people."), T("Use your real name."), T("Do not share anyone's private information.")];
	const Own = {
		neighborhood: [T("Keep it local. National politics has other places."), T("One listing per item, and take it down when it is gone."), T("Do not post exact home addresses.")],
		building: [T("Report faults here so everyone sees they are being handled."), T("Respect quiet hours."), T("What we discuss here stays among residents.")],
		group: [T("Stay on topic."), T("Tell the organizer early if you cannot come.")],
	}[Kind];
	return [...Shared, ...Own].join("\n");
}

export function SuggestWelcome(T: Translate, Kind: Kind, name: string) {
	return {
		neighborhood: T("Welcome to {name}. Say hello, look through the events, and ask anything you would ask a neighbor.", { name }),
		building: T("Welcome to {name}. Official notices are on the notice board. If something is broken, use Report an issue.", { name }),
		group: T("Welcome to {name}. Introduce yourself and see when we meet next.", { name }),
	}[Kind];
}

export function SuggestStarters(T: Translate, Kind: Kind, name: string): Starter[] {
	const Welcome: Starter = { Category: "announcement", IsOn: true, Title: T("Welcome to {name}", { name }), Body: T("This is our new place to share news, ask for help, and plan things together. It takes a few neighbors to get going, so please invite the people next door.") };
	const Hello: Starter = { Category: "question", IsOn: true, Title: T("Who is here?"), Body: T("Say hello in a comment. Tell us how long you have lived here and one thing you could help a neighbor with.") };
	const Own: Record<Kind, Starter> = {
		neighborhood: { Category: "question", IsOn: true, Title: T("What would make this neighborhood better?"), Body: T("Small things count: a bench, a repaired light, a summer get-together. Write yours below.") },
		building: { Category: "announcement", IsOn: false, Title: T("Important contacts for our building"), Body: T("Building manager:\nElevator service:\nPlumbing emergency:\nElectricity faults:") },
		group: { Category: "question", IsOn: true, Title: T("When does it suit you to meet?"), Body: T("Write which days and times work for you, and we will pick the one that suits most people.") },
	};
	return [Welcome, Hello, Own[Kind]];
}

export function InviteMessage(T: Translate, name: string, url: string) {
	return T("Hi, we have started using Neighborly for {name}: news, help between neighbors, and events in one place. Join here: {url}", { name, url });
}
