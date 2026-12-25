import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="mx-auto max-w-3xl space-y-4">
			<Skeleton className="h-8 w-32" />
			<Skeleton className="h-12" />
			<div className="flex gap-2"><Skeleton className="h-10 w-52" /><Skeleton className="h-10 w-52" /></div>
			<SkeletonRows Count={5} />
		</div>
	);
}
