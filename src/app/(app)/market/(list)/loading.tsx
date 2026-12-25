import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy>
			<Skeleton className="h-8 w-44" />
			<Skeleton className="mt-2 h-4 w-64" />
			<Skeleton className="mt-6 h-10 w-full" />
			<div className="mt-8 flex gap-10">
				<div className="hidden w-48 space-y-3 lg:block">{Array.from({ length: 10 }, (_Unused, Position) => <Skeleton key={Position} className="h-5 w-36" />)}</div>
				<div className="grid flex-1 grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5">
					{Array.from({ length: 9 }, (_Unused, Position) => <div key={Position}><Skeleton className="aspect-square rounded-lg sm:aspect-[4/3]" /><Skeleton className="mt-3 h-4 w-16" /><Skeleton className="mt-2 h-4 w-4/5" /></div>)}
				</div>
			</div>
		</div>
	);
}
