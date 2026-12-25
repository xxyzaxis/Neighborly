import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" className="max-w-3xl">
			<Skeleton className="h-8 w-44" />
			<div className="mt-6 flex gap-1.5 overflow-hidden">{Array.from({ length: 12 }, (_Unused, Item) => <Skeleton key={Item} className="h-18 w-14 shrink-0" />)}</div>
			<Skeleton className="mt-6 mb-3 h-5 w-48" />
			<div className="divide-y divide-line rounded-lg border border-line">{Array.from({ length: 8 }, (_Unused, Item) => <div key={Item} className="flex h-13 items-center gap-4 px-4"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-16" /></div>)}</div>
		</div>
	);
}
