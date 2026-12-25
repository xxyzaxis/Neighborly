import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div role="status" aria-busy className="mx-auto max-w-2xl pt-8">
			<div className="flex items-center gap-3"><Skeleton className="size-14 rounded-full" /><div className="space-y-2"><Skeleton className="h-4 w-52" /><Skeleton className="h-3 w-32" /></div></div>
			<Skeleton className="mt-6 h-9 w-4/5" />
			<Skeleton className="mt-4 h-20 w-full" />
			<Skeleton className="mt-8 h-44 w-full" />
		</div>
	);
}
