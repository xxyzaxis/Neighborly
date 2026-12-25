import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return <div className="max-w-3xl"><Skeleton className="mb-3 h-7 w-48" /><Skeleton className="mb-4 h-4 w-80 max-w-full" /><SkeletonRows Count={3} /></div>;
}
