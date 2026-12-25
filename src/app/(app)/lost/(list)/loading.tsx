import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy>
			<Skeleton className="h-8 w-40" />
			<Skeleton className="mt-8 h-px w-full" />
			<div className="mt-8 flex gap-6 overflow-hidden sm:grid sm:grid-cols-3">{[1, 2, 3].map((Item) => <div key={Item} className="w-[72vw] shrink-0 sm:w-auto"><Skeleton className="aspect-[4/5] rounded-lg" /><Skeleton className="mt-3 h-4 w-24" /><Skeleton className="mt-2 h-5 w-40" /></div>)}</div>
		</div>
	);
}
