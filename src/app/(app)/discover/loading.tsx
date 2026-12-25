import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div aria-busy>
			<Skeleton className="h-8 w-36" />
			<div className="mt-7 grid grid-cols-2 gap-3 border-y border-line py-4 lg:grid-cols-4">{[1, 2, 3, 4, 5, 6, 7, 8].map((Item) => <Skeleton key={Item} className="h-10" />)}</div>
			<div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
				<div>{[1, 2, 3, 4].map((Row) => <div key={Row} className="flex gap-4 border-b border-line py-3"><Skeleton className="size-11" /><div className="flex-1 space-y-2.5"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3.5 w-2/3" /></div></div>)}</div>
				<div className="space-y-4">{[1, 2, 3].map((Row) => <Skeleton key={Row} className="h-16" />)}</div>
			</div>
		</div>
	);
}
