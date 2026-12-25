import type { MouseEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import { Once } from "@/ui/button";

describe("buttons", () => {
	it("ignore a second press until the first one is finished", async () => {
		const Work = vi.fn(() => new Promise<void>(() => {}));
		const Event = { currentTarget: {} } as MouseEvent<HTMLButtonElement>;
		Once(Work)(Event);
		Once(Work)(Event);
		expect(Work).toHaveBeenCalledTimes(1);
		Once(Work)({ currentTarget: {} } as MouseEvent<HTMLButtonElement>);
		expect(Work).toHaveBeenCalledTimes(2);
	});

	it("work again afterwards", async () => {
		const Work = vi.fn(() => Promise.resolve());
		const Event = { currentTarget: {} } as MouseEvent<HTMLButtonElement>;
		Once(Work)(Event);
		await new Promise((Resolve) => setTimeout(Resolve, 0));
		Once(Work)(Event);
		expect(Work).toHaveBeenCalledTimes(2);
	});
});
