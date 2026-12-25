"use server";

import { RunAction } from "@/server/action";
import { CreateIssue, FindSimilarIssues, PlanIssue, UpdateIssueStatus, WithdrawIssue, type IssueInput } from "@/server/services/issues";
import { RequireViewer } from "@/server/session";

export async function CreateIssueAction(Input: IssueInput & { CommunityId: string }) {
	return RunAction(async () => CreateIssue(await RequireViewer(), Input));
}

export async function FindSimilarAction(CommunityId: string, Text: string, Category?: string) {
	return RunAction(async () => FindSimilarIssues(await RequireViewer(), CommunityId, Text, Category));
}

export async function UpdateIssueStatusAction(Id: string, Input: { From?: "submitted" | "reviewed" | "forwarded" | "resolved" | "declined"; Status: "reviewed" | "forwarded" | "resolved" | "declined"; Note?: string; ForwardedTo?: string }) {
	return RunAction(async () => UpdateIssueStatus(await RequireViewer(), Id, Input));
}

export async function PlanIssueAction(Id: string, Input: { AssigneeId: string | null; DueOn: string | null; StaffNote: string }, Before?: Record<string, unknown>) {
	return RunAction(async () => PlanIssue(await RequireViewer(), Id, Input, Before));
}

export async function WithdrawIssueAction(Id: string) {
	return RunAction(async () => WithdrawIssue(await RequireViewer(), Id));
}
