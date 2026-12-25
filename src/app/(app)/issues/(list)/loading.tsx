import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy>
			<Skeleton className="h-8 w-48" />
			<Skeleton className="mt-3 h-4 w-96 max-w-full" />
			<div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
				<div className="divide-y divide-line">{Array.from({ length: 5 }, (_Unused, Position) => <div key={Position} className="flex gap-4 py-4"><div className="flex-1 space-y-2.5"><Skeleton className="h-3 w-40" /><Skeleton className="h-4 w-3/5" /><Skeleton className="h-1 w-64" /></div><Skeleton className="size-20" /></div>)}</div>
				<Skeleton className="hidden h-[560px] rounded-lg lg:block" />
			</div>
		</div>
	);
}
