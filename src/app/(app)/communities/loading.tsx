import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div className="max-w-[820px]">
			<div className="mb-6 flex justify-between"><Skeleton className="h-8 w-44" /><Skeleton className="h-10 w-40" /></div>
			<SkeletonRows Count={5} />
		</div>
	);
}
