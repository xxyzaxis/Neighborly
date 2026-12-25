import { Skeleton, SkeletonRows } from "@/ui/display";

export default function NotificationsLoading() {
	return <div className="mx-auto max-w-2xl"><Skeleton className="mb-5 h-7 w-44" /><Skeleton className="mb-2 h-10 w-full" /><SkeletonRows Count={6} /></div>;
}
