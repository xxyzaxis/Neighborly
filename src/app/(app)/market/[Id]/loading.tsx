import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy className="grid gap-x-10 gap-y-6 pt-8 lg:grid-cols-[minmax(0,1fr)_340px]">
			<Skeleton className="aspect-[4/3] rounded-lg" />
			<div><Skeleton className="h-4 w-32" /><Skeleton className="mt-3 h-8 w-4/5" /><Skeleton className="mt-3 h-6 w-20" /><Skeleton className="mt-6 h-11 w-full" /><Skeleton className="mt-6 h-24 w-full" /></div>
		</div>
	);
}
