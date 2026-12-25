import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy className="pt-8">
			<Skeleton className="h-4 w-40" /><Skeleton className="mt-3 h-8 w-96 max-w-full" /><Skeleton className="mt-3 h-4 w-52" />
			<div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
				<div className="space-y-7">{[1, 2, 3].map((Step) => <div key={Step} className="flex gap-4"><Skeleton className="size-8 rounded-full" /><div className="flex-1 space-y-2 pt-1"><Skeleton className="h-4 w-56" /><Skeleton className="h-3 w-40" /></div></div>)}</div>
				<Skeleton className="aspect-[4/3] rounded-lg" />
			</div>
		</div>
	);
}
