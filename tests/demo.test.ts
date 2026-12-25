import { describe, expect, it } from "vitest";

import { Slovak } from "@/i18n/sk";
import { DemoPeople } from "@/lib/demo";
import { EnterDemo } from "@/server/services/demo";

describe("public demo", () => {
	it("introduces every person in Slovak too", () => {
		for (const Person of DemoPeople) expect([Slovak[Person.Role], Slovak[Person.Text]], Person.Key).not.toContain(undefined);
	});

	it("does not sign anyone in outside the public demo", async () => {
		await expect(EnterDemo("martin", "en")).rejects.toThrow("Not found.");
	});
});
