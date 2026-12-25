import { SkeletonRows } from "@/ui/display";

export default function Loading() {
	return <div className="max-w-[720px]"><SkeletonRows Count={4} /></div>;
}
