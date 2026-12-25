import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy className="grid gap-x-12 gap-y-6 pt-8 md:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
			<Skeleton className="aspect-[4/5] rounded-lg" />
			<div><Skeleton className="h-10 w-28" /><Skeleton className="mt-3 h-7 w-72 max-w-full" /><Skeleton className="mt-6 h-32 w-full" /><Skeleton className="mt-6 h-11 w-full max-w-sm" /></div>
		</div>
	);
}
