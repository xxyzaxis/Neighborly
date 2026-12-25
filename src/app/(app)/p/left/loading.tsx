import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="max-w-3xl space-y-5">
			<Skeleton className="h-8 w-48" />
			<Skeleton className="h-4 w-80 max-w-full" />
			<SkeletonRows Count={4} />
		</div>
	);
}
