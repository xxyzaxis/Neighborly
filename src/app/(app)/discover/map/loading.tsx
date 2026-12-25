import { Skeleton } from "@/ui/display";

export default function Loading() {
	return <div aria-busy><Skeleton className="h-8 w-24" /><Skeleton className="mt-5 h-9 w-full max-w-lg" /><Skeleton className="mt-4 h-[60dvh] rounded-lg" /></div>;
}
