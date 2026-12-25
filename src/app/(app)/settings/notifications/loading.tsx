import { Skeleton } from "@/ui/display";

export default function NotificationSettingsLoading() {
	return <div role="status" className="max-w-2xl space-y-3"><Skeleton className="mb-6 h-7 w-56" />{Array.from({ length: 9 }, (_Unused, Position) => <Skeleton key={Position} className="h-10 w-full" />)}</div>;
}
