import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status">
			<span className="sr-only">…</span>
			<Skeleton className="mb-2 h-7 w-44" />
			<Skeleton className="mb-6 h-4 w-72 max-w-full" />
			<div className="space-y-3">{Array.from({ length: 8 }, (_Unused, Position) => <Skeleton key={Position} className="h-10 w-full" />)}</div>
		</div>
	);
}
