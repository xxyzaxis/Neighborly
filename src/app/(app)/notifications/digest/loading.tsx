import { Skeleton, SkeletonRows } from "@/ui/display";

export default function DigestLoading() {
	return <div className="mx-auto max-w-2xl"><Skeleton className="mb-3 h-8 w-56" /><Skeleton className="mb-8 h-4 w-80 max-w-full" /><Skeleton className="mb-8 h-32 w-full" /><SkeletonRows Count={3} /></div>;
}
