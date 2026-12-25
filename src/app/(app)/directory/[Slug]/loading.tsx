import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div aria-busy>
			<Skeleton className="mb-5 aspect-[16/9] w-full rounded-lg sm:aspect-[3/1]" />
			<div className="flex gap-4"><Skeleton className="size-16" /><div className="flex-1 space-y-2.5 pt-1"><Skeleton className="h-6 w-56 max-w-full" /><Skeleton className="h-4 w-40" /></div></div>
			<div className="mt-7 space-y-3"><Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></div>
		</div>
	);
}
