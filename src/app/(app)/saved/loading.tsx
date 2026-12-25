import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="mx-auto max-w-3xl space-y-6">
			<Skeleton className="h-8 w-56" />
			<Skeleton className="h-5 w-40" />
			<SkeletonRows Count={5} />
		</div>
	);
}
