import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" className="max-w-4xl">
			<Skeleton className="mb-8 h-8 w-40" />
			{[1, 2].map((Item) => <div key={Item} className="grid gap-x-10 gap-y-4 border-t border-line py-7 first-of-type:border-t-0 lg:grid-cols-[200px_minmax(0,1fr)]"><Skeleton className="h-5 w-24" /><div className="space-y-5"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-28 w-full" /></div></div>)}
		</div>
	);
}
