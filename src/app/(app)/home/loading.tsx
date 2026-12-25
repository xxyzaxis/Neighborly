import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="xl:grid xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-12">
			<div className="space-y-5">
				<div className="space-y-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-64" /></div>
				<Skeleton className="h-28 rounded-lg" />
				<Skeleton className="h-14 rounded-lg" />
				<Skeleton className="h-10 w-80 max-w-full" />
				<SkeletonRows Count={4} />
			</div>
			<div className="hidden space-y-4 xl:block">{[0, 1, 2, 3, 4, 5].map((Position) => <div key={Position} className="flex gap-3"><Skeleton className="size-11" /><div className="flex-1 space-y-2 pt-1"><Skeleton className="h-3.5 w-4/5" /><Skeleton className="h-3.5 w-1/2" /></div></div>)}</div>
		</div>
	);
}
