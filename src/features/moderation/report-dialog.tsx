"use client";

export type ReportTarget = { PostId: string } | { CommentId: string } | { MessageId: string } | { ReviewId: string } | { BusinessId: string } | { UserId: string };

export function ReportDialog(_Props: { Target: ReportTarget; CommunityId?: string; IsOpen: boolean; OnClose: () => void }) {
	return null;
}
