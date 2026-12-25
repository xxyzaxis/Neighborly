import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" className="space-y-6">
			<span className="sr-only">…</span>
			<Skeleton className="h-8 w-48" />
			<div className="grid grid-cols-2 gap-6 sm:grid-cols-4">{[0, 1, 2, 3].map((Item) => <Skeleton key={Item} className="h-16" />)}</div>
			<Skeleton className="h-56" />
		</div>
	);
}
