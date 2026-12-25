export async function register() {
	if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.INLINE_JOBS === "false") return;
	const Shared = globalThis as unknown as { NeighborlyJobs?: NodeJS.Timeout };
	if (Shared.NeighborlyJobs) return;
	Shared.NeighborlyJobs = setInterval(async () => {
		const { RunJobs } = await import("./server/jobs");
		await RunJobs().catch((Caught) => console.error("[jobs]", Caught));
	}, 60_000);
}

export async function onRequestError(Caught: unknown, Request: { path: string }) {
	if (process.env.NEXT_RUNTIME !== "nodejs") return;
	if (Caught instanceof Error && /destination stream (errored|closed)|aborted/i.test(Caught.message)) return;
	const { LogError } = await import("./server/observability");
	await LogError("render", Caught, Request.path);
}
