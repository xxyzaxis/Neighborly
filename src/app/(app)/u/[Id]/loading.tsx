import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<>
			<div className="flex flex-col gap-5 border-b border-line pb-7 sm:flex-row"><Skeleton className="size-20 rounded-full sm:size-24" /><div className="flex-1 space-y-3 pt-1"><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-full max-w-md" /></div></div>
			<div className="grid gap-12 pt-7 lg:grid-cols-[minmax(0,1fr)_300px]"><SkeletonRows Count={3} /><div className="space-y-4"><Skeleton className="h-5 w-40" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div></div>
		</>
	);
}
