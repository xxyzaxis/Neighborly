export class AppError extends Error {
	constructor(
		message: string,
		public Code: "unauthenticated" | "forbidden" | "not_found" | "invalid" | "rate_limited" | "conflict" | "upgrade_required" | "changed" = "invalid",
		public Field?: string,
		public Params?: Record<string, string | number>,
		public Details?: { Version?: string; Current: Record<string, unknown> },
	) {
		super(message);
	}
}

export type Result<Data> = { Ok: true; Data: Data } | { Ok: false; Error: string; Code: string; Field?: string; Details?: AppError["Details"] };
