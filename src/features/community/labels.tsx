import { Building2, Landmark, Trees, Users } from "lucide-react";

import type { Translate } from "@/i18n";
import { Roles } from "@/lib/catalog";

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

export function FormatDistance(T: Translate, Distance: number) {
	return Distance < 1.5 ? T("In your area") : T("{n} km away", { n: Math.round(Distance) });
}

type Entry = { Action: string; Person?: string; Detail?: string; From?: string; To?: string; Fields?: string[] };

export function DescribeEntry(T: Translate, Row: Entry) {
	const person = Row.Person || T("Former member");
	const Role = (Value?: string) => T(Roles[Value as keyof typeof Roles] ?? "Resident");
	const Known: Record<string, () => string> = {
		"moderation.remove_content": () => T("Removed content by {person}", { person }),
		"moderation.restore_content": () => T("Restored content by {person}", { person }),
		"moderation.warn": () => T("Warned {person}", { person }),
		"moderation.restrict": () => T("Stopped {person} from posting for a time", { person }),
		"moderation.unrestrict": () => T("Lifted a posting restriction"),
		"moderation.ban": () => T("Banned {person}", { person }),
		"moderation.unban": () => T("Lifted the ban of {person}", { person }),
		"moderation.remove_member": () => T("Removed {person} from the community", { person }),
		"moderation.dismiss": () => T("Closed a report without action"),
		"moderation.escalate": () => T("Passed a report to Neighborly"),
		"platform.report_decided": () => T("Decided a report"),
		"platform.report_returned": () => T("Returned a report to the community"),
		"platform.remove_content": () => T("Removed content by {person}", { person }),
		"platform.restore_content": () => T("Restored content by {person}", { person }),
		"platform.warn": () => T("Warned {person}", { person }),
		"platform.ban": () => T("Banned {person}", { person }),
		"appeal.upheld": () => T("Kept a decision after an appeal by {person}", { person }),
		"appeal.overturned": () => T("Reversed a decision after an appeal by {person}", { person }),
		"member.approved": () => T("Approved {person}", { person }),
		"member.declined": () => T("Declined the request of {person}", { person }),
		"member.verified": () => T("Verified {person}", { person }),
		"member.unverified": () => T("Removed the verification of {person}", { person }),
		"member.left": () => T("{person} left the team and the community", { person }),
		"member.role_changed": () => T("Changed the role of {person} from {from} to {to}", { person, from: Role(Row.From), to: Role(Row.To) }),
		"invitation.created": () => T("Created the invitation {name}", { name: Row.Detail ?? "" }),
		"invitation.revoked": () => T("Withdrew an invitation"),
		"invitation.emailed": () => T("Sent invitations by email"),
		"announcement.created": () => T("Published an announcement"),
		"announcement.published": () => T("Published the announcement {title}", { title: Row.Detail ?? "" }),
		"announcement.publish": () => T("Published the announcement {title}", { title: Row.Detail ?? "" }),
		"announcement.end": () => T("Ended the announcement {title}", { title: Row.Detail ?? "" }),
		"announcement.delete": () => T("Deleted the scheduled announcement {title}", { title: Row.Detail ?? "" }),
		"announcement.deleted": () => T("Deleted an announcement"),
		"announcement.edited": () => T("Edited an announcement"),
		"announcement.restored": () => T("Restored an announcement"),
		"post.pinned": () => T("Pinned a post"),
		"post.unpinned": () => T("Unpinned a post"),
		"post.locked": () => T("Locked a discussion"),
		"post.unlocked": () => T("Unlocked a discussion"),
		"community.created": () => T("Started the community"),
		"community.closed": () => T("Closed the community"),
		"community.updated": () => (Row.To ? T("Changed who can join") : T("Changed the settings")),
		"community.handed_over": () => T("Handed the community over to {person}", { person }),
		"community.exported": () => T("Downloaded an export"),
		"community.verified": () => T("Marked the community as official"),
		"facility.create": () => T("Added a shared space"),
		"facility.update": () => T("Changed a shared space"),
		"facility.archive": () => T("Closed a shared space"),
		"facility.cancel_booking": () => T("Cancelled a booking"),
		"organization.community_linked": () => T("Linked the community to {name}", { name: Row.Detail ?? "" }),
		"organization.community_unlinked": () => T("Unlinked the community from {name}", { name: Row.Detail ?? "" }),
	};
	const Plain = Row.Action.replace(/[._]/g, " ");
	return Known[Row.Action]?.() ?? Plain.charAt(0).toUpperCase() + Plain.slice(1);
}
