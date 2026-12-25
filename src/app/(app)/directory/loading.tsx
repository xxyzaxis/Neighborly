import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div aria-busy>
			<Skeleton className="h-8 w-40" />
			<Skeleton className="mt-3 h-4 w-72" />
			<div className="mt-7 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
				<div className="space-y-2 max-lg:hidden">{[1, 2, 3, 4, 5, 6].map((Row) => <Skeleton key={Row} className="h-9" />)}</div>
				<div>
					<Skeleton className="h-10" />
					{[1, 2, 3, 4, 5].map((Row) => <div key={Row} className="flex gap-4 border-b border-line py-4"><Skeleton className="h-24 w-24 sm:w-36" /><div className="flex-1 space-y-2.5 pt-1"><Skeleton className="h-5 w-44" /><Skeleton className="h-3.5 w-60 max-w-full" /><Skeleton className="h-3.5 w-40" /></div></div>)}
				</div>
			</div>
		</div>
	);
}
