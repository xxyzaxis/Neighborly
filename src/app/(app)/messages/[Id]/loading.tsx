import { Skeleton } from "@/ui/display";

export default function ThreadLoading() {
	return (
		<div role="status" className="fixed inset-0 z-40 flex flex-col bg-canvas lg:static lg:z-auto lg:h-full">
			<div className="flex h-16 items-center gap-3 border-b border-line px-5"><Skeleton className="size-10 rounded-full" /><Skeleton className="h-4 w-36" /></div>
			<div className="flex flex-1 flex-col justify-end gap-3 px-5 py-5">
				<Skeleton className="h-10 w-3/5 max-w-80" />
				<Skeleton className="h-16 w-2/3 max-w-96 self-end" />
				<Skeleton className="h-10 w-2/5 max-w-60" />
			</div>
			<div className="border-t border-line p-4"><Skeleton className="h-11 w-full" /></div>
		</div>
	);
}
