import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" className="max-w-3xl">
			<Skeleton className="h-8 w-44" />
			<Skeleton className="mt-3 h-4 w-80 max-w-full" />
			<div className="mt-8 divide-y divide-line">{[1, 2, 3].map((Item) => <div key={Item} className="flex gap-4 py-5"><Skeleton className="size-6" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-3/5" /></div></div>)}</div>
		</div>
	);
}
