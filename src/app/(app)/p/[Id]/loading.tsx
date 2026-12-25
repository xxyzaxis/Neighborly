import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="mx-auto max-w-[680px] space-y-4">
			<Skeleton className="h-4 w-20" />
			<div className="flex gap-3"><Skeleton className="size-10 rounded-full" /><div className="space-y-2 pt-1"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3.5 w-24" /></div></div>
			<Skeleton className="h-6 w-4/5" />
			<Skeleton className="h-24" />
			<SkeletonRows Count={3} />
		</div>
	);
}
