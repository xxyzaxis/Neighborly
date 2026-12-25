import { Skeleton } from "@/ui/display";

export default function Loading() {
	return (
		<div className="max-w-2xl space-y-6"><Skeleton className="h-8 w-52" />{[0, 1, 2, 3, 4].map((Row) => <div key={Row} className="space-y-2.5 border-t border-line pt-5"><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-72 max-w-full" /></div>)}</div>
	);
}
