import { DescribeEntry } from "@/features/community/audit";
import type { Translate } from "@/i18n";
import { BusinessCategories } from "@/lib/catalog";
import type { AuditEntry } from "@/server/services/platform";
import { FormatPrice } from "@/ui/time";

export function DescribeAction(T: Translate, Row: Pick<AuditEntry, "Action" | "Subject" | "Person" | "Data">) {
	const Text = (Key: string) => (typeof Row.Data[Key] === "string" ? (Row.Data[Key] as string) : "");
	const name = Row.Subject || Text("Name") || Text("Title") || T("something that no longer exists");
	const person = Row.Person || T("Former member");
	const Known: Record<string, () => string> = {
		"account.deleted": () => T("An account was deleted"),
		"account.export": () => T("Downloaded their own data"),
		"account.terms": () => T("Accepted the terms"),
		"ambassador.approved": () => T("Accepted {person} as an ambassador", { person }),
		"ambassador.rejected": () => T("Declined the ambassador application of {person}", { person }),
		"business.suggested": () => T("Added the business {name}", { name }),
		"business.placed": () => T("Set the place of {name} to {place}", { name, place: Text("Place") }),
		"business.updated": () => T("Changed the details of {name}", { name }),
		"business.renamed": () => T("Renamed {old} to {name}", { old: Text("OldName"), name: Text("Name") }),
		"business.change_requested": () => T("Asked to rename {old} to {name}", { old: Text("OldName"), name: Text("Name") }),
		"business.change_withdrawn": () => T("Took back the new name {name}", { name: Text("Name") }),
		"business.change_approved": () => T("Approved the change from {old} to {name}", { old: Text("OldName"), name: Text("Name") }),
		"business.change_rejected": () => T("Declined the change from {old} to {name}", { old: Text("OldName"), name: Text("Name") }),
		"business.claim_approved": () => T("Confirmed the owner of {name}", { name }),
		"business.claim_rejected": () => T("Declined a request to manage {name}", { name }),
		"business.removed": () => T("Removed {name} from the directory", { name }),
		"business.handed_over": () => T("Handed {name} over to {person}", { name, person }),
		"business.owner_left": () => T("{person} stopped managing {name}", { name, person }),
		"business.owner_removed": () => T("Removed {person} as the manager of {name}", { name, person }),
		"pilot.granted": () => T("Started a pilot for {name}", { name }),
		"pilot.revoked": () => T("Ended the pilot of {name}", { name }),
		"pilot.requested": () => T("Asked for a pilot for {name}", { name }),
		"pilot.declined": () => T("Declined the pilot for {name}", { name }),
		"review.removed": () => T("Removed a review of {name}", { name }),
		"review.restored": () => T("Restored a review of {name}", { name }),
		"sponsorship.approved": () => T("Approved the advertisement {name}", { name }),
		"sponsorship.rejected": () => T("Declined the advertisement {name}", { name }),
		"sponsorship.paid": () => T("Recorded the payment for {name}", { name }),
		"sponsorship.stopped": () => T("Stopped the advertisement {name}", { name }),
		"flag.saved": () => T("Changed the feature flag {name}", { name }),
		"flag.deleted": () => T("Deleted the feature flag {name}", { name }),
		"organization.created": () => T("Created the organization {name}", { name }),
		"organization.updated": () => T("Changed the organization {name}", { name }),
		"organization.deleted": () => T("Deleted the organization {name}", { name }),
		"organization.member_added": () => T("Added {person} to {name}", { person, name }),
		"organization.member_left": () => T("{person} left {name}", { person, name }),
		"organization.member_removed": () => T("Removed {person} from {name}", { person, name }),
		"organization.role_changed": () => T("Changed the role of {person} in {name}", { person, name }),
		"organization.verified": () => T("Marked {name} as verified", { name }),
		"organization.unverified": () => T("Removed the verified mark of {name}", { name }),
		"ticket.closed": () => T("Closed a support request"),
		"ticket.reopened": () => T("Opened a support request again"),
		"ticket.answered": () => T("Answered a support request"),
		"user.role_changed": () => T("Changed the platform role of {person}", { person }),
		"user.suspended": () => T("Suspended the account of {person}", { person }),
		"user.unsuspended": () => T("Lifted the suspension of {person}", { person }),
		"user.viewed": () => T("Opened the account of {person}", { person }),
	};
	return Known[Row.Action]?.() ?? DescribeEntry(T, { Action: Row.Action, Person: Row.Person ?? undefined, Detail: Text("Title") || Text("Label") || Text("Name") || (Row.Subject ?? ""), From: Text("From"), To: Text("To") });
}

export function ListFacts(T: Translate, Data: Record<string, unknown>) {
	const Fields: Record<string, string> = { Description: T("Description"), Address: T("Address"), ServiceArea: T("Area it serves"), Phone: T("Phone"), Email: T("Public email"), Website: T("Website"), Lat: T("Place on the map"), Lng: T("Place on the map"), PlaceId: T("Town or neighborhood") };
	const Cents = Data.PaidCents ?? Data.PriceCents;
	const Changed = Array.isArray(Data.Fields) ? [...new Set(Data.Fields.flatMap((Name) => Fields[String(Name)] ?? []))] : [];
	const Kind = typeof Data.Category === "string" && typeof Data.OldCategory === "string" && Data.Category !== Data.OldCategory ? [Data.OldCategory, Data.Category].map((Key) => T(BusinessCategories[Key as keyof typeof BusinessCategories] ?? "Other services")).join(" → ") : "";
	return [Data.Reason, Data.Note, Changed.length > 0 && Changed.join(", "), Kind, typeof Cents === "number" && FormatPrice(Cents, T.Language), Data.IsFlagged === true && T("Sounds official")].filter((Item): Item is string => typeof Item === "string" && Item !== "");
}

export function AreaLabel(T: Translate, Area: string) {
	const Known: Record<string, string> = { account: T("Accounts"), ambassador: T("Ambassadors"), announcement: T("Announcements"), appeal: T("Appeals"), billing: T("Billing"), business: T("Businesses"), community: T("Communities"), event: T("Events"), facility: T("Shared spaces"), flag: T("Feature flags"), invitation: T("Invitations"), issue: T("Issues"), member: T("Members"), moderation: T("Moderation"), organization: T("Organizations"), payment: T("Payments"), pilot: T("Pilots"), platform: T("Neighborly team"), poll: T("Polls"), post: T("Posts"), review: T("Reviews"), sponsorship: T("Sponsorships"), subscription: T("Subscriptions"), ticket: T("Support"), user: T("Users") };
	return Known[Area] ?? Area;
}
