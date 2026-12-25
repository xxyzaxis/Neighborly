import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status">
			<Skeleton className="mb-6 h-6 w-20" />
			<Skeleton className="mb-6 aspect-[16/9] max-h-[380px] w-full rounded-lg sm:aspect-[21/9]" />
			<div className="gap-x-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px]">
				<div className="flex gap-8"><Skeleton className="h-28 w-24" /><div className="flex-1 space-y-3"><Skeleton className="h-5 w-28" /><Skeleton className="h-8 w-4/5" /><Skeleton className="h-4 w-48" /><Skeleton className="h-4 w-56" /></div></div>
				<Skeleton className="mt-6 h-56 rounded-lg lg:mt-0" />
			</div>
		</div>
	);
}
