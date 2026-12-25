export class AppError extends Error {
	constructor(
		message: string,
		public Code: "unauthenticated" | "forbidden" | "not_found" | "invalid" | "rate_limited" | "conflict" | "upgrade_required" = "invalid",
		public Field?: string,
		public Params?: Record<string, string | number>,
	) {
		super(message);
	}
}

export type Result<Data> = { Ok: true; Data: Data } | { Ok: false; Error: string; Code: string; Field?: string };
