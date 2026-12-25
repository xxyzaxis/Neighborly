import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status">
			<div className="mb-6 flex items-end justify-between"><Skeleton className="h-8 w-32" /><Skeleton className="h-10 w-36" /></div>
			<Skeleton className="h-10 w-full" />
			<div className="mt-4 flex gap-2"><Skeleton className="h-10 w-44" /><Skeleton className="h-10 w-28" /><Skeleton className="h-10 w-28" /></div>
			<div className="mt-6 divide-y divide-line">
				{[1, 2, 3, 4].map((Item) => (
					<div key={Item} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-7 sm:grid-cols-[76px_minmax(0,1fr)] sm:gap-5">
						<div className="space-y-2"><Skeleton className="h-3 w-8" /><Skeleton className="h-9 w-12" /><Skeleton className="h-3 w-8" /></div>
						<div className="flex gap-4"><div className="flex-1 space-y-2.5"><Skeleton className="h-3 w-28" /><Skeleton className="h-5 w-3/5" /><Skeleton className="h-3 w-4/5" /></div><Skeleton className="h-18 w-24 sm:h-27 sm:w-36" /></div>
					</div>
				))}
			</div>
		</div>
	);
}
