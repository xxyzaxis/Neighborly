import { Skeleton, SkeletonRows } from "@/ui/display";

export default function MessagesLoading() {
	return <div className="max-w-md"><Skeleton className="mb-6 h-7 w-32" /><SkeletonRows Count={5} /></div>;
}
