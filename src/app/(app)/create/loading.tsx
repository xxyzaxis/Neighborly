import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div className="mx-auto max-w-2xl space-y-5">
			<Skeleton className="h-8 w-56" />
			<div className="flex flex-wrap gap-2">{[0, 1, 2, 3].map((Position) => <Skeleton key={Position} className="h-9 w-28" />)}</div>
			<Skeleton className="h-10" />
			<Skeleton className="h-10" />
			<Skeleton className="h-36" />
			<Skeleton className="size-24" />
		</div>
	);
}
