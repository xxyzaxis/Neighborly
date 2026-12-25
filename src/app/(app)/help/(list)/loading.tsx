import { Skeleton, SkeletonRows } from "@/ui/display";

export default function Loading() {
	return (
		<div aria-busy className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_290px]">
			<div>
				<Skeleton className="h-9 w-80 max-w-full" />
				<Skeleton className="mt-3 h-4 w-96 max-w-full" />
				<div className="mt-4 flex gap-2"><Skeleton className="h-10 w-32" /><Skeleton className="h-10 w-32" /></div>
				<Skeleton className="mt-8 h-px w-full" />
				<SkeletonRows Count={5} />
			</div>
			<div className="hidden space-y-4 pt-2 lg:block"><Skeleton className="h-5 w-32" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
		</div>
	);
}
