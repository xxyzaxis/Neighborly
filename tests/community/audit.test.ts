import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { DescribeEntry } from "@/features/community/audit";
import { Compare } from "@/features/feed/revisions";
import { MakeT } from "@/i18n";
import { Slovak } from "@/i18n/sk";

it("names every action that a community log can hold, in both languages", () => {
	const Found = new Set(["remove_content", "restore_content", "warn", "restrict", "ban", "remove_member"].flatMap((Kind) => [`moderation.${Kind}`, `platform.${Kind}`]));
	for (const Name of ["unban", "unrestrict"]) Found.add(`moderation.${Name}`);
	for (const Name of ["appeal.upheld", "appeal.overturned", "announcement.end", "announcement.delete", "announcement.publish", "platform.suspend", ...["activated", "canceled", "changed", "cancel_scheduled", "resumed", "active", "trialing", "past_due", "unpaid", "incomplete"].map((State) => `subscription.${State}`)]) Found.add(Name);
	for (const File of readdirSync("src/server/services")) {
		for (const Call of readFileSync(`src/server/services/${File}`, "utf8").matchAll(/await Audit\([^{]*\{ CommunityId/g)) for (const Name of Call[0].matchAll(/"([a-z]+\.[a-z_]+)"/g)) Found.add(Name[1]!);
	}
	expect(Found.size).toBeGreaterThan(60);
	for (const Language of ["en", "sk"] as const) expect([...Found].filter((Action) => DescribeEntry(MakeT(Language), { Action }).includes(Action))).toEqual([]);
	expect(DescribeEntry(MakeT("sk"), { Action: "new.thing" })).toBe("Iná zmena (new.thing)");
});

it("translates form messages and notifications that the general check cannot see", () => {
	const Files = ["services/admission.ts", "services/communities.ts", "services/invitations.ts", "services/members.ts", "services/moderation.ts", "services/posts.ts"];
	const Missing = Files.flatMap((File) => [...readFileSync(`src/server/${File}`, "utf8").matchAll(/"([A-Z][^"\n]{12,}[.}])"/g)].map((Match) => Match[1]!)).filter((Text) => !Slovak[Text]);
	expect(Missing).toEqual([]);
});

it("marks only the words that changed", () => {
	expect(Compare("Water off on Tuesday at 8", "Water off on Friday at 8")).toEqual([{ Kind: "same", Text: "Water off on " }, { Kind: "gone", Text: "Tuesday " }, { Kind: "new", Text: "Friday " }, { Kind: "same", Text: "at 8" }]);
});
