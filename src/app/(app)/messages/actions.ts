"use server";

import { RunAction } from "@/server/action";
import { AnswerRequest, ClearThread, DeleteMessage, MarkThreadRead, MuteThread, SendMessage, StartConversation, type MessageContext } from "@/server/services/messages";
import { SetBlock } from "@/server/services/profiles";
import { RequireViewer } from "@/server/session";

export async function StartConversationAction(Input: { UserId: string; Context?: MessageContext; Body: string }) {
	return RunAction(async () => StartConversation(await RequireViewer(), Input));
}

export async function SendMessageAction(Input: { ConversationId: string; Id: string; Body: string; MediaId: string | null }) {
	return RunAction(async () => SendMessage(await RequireViewer(), Input));
}

export async function AnswerRequestAction(ConversationId: string, IsAccepted: boolean) {
	return RunAction(async () => AnswerRequest(await RequireViewer(), ConversationId, IsAccepted));
}

export async function MarkThreadReadAction(ConversationId: string, MessageId: string) {
	return RunAction(async () => MarkThreadRead(await RequireViewer(), ConversationId, MessageId));
}

export async function MuteThreadAction(ConversationId: string, IsMuted: boolean) {
	return RunAction(async () => MuteThread(await RequireViewer(), ConversationId, IsMuted));
}

export async function ClearThreadAction(ConversationId: string) {
	return RunAction(async () => ClearThread(await RequireViewer(), ConversationId));
}

export async function DeleteMessageAction(MessageId: string) {
	return RunAction(async () => DeleteMessage(await RequireViewer(), MessageId));
}

export async function BlockAction(PersonId: string, IsOn: boolean) {
	return RunAction(async () => SetBlock(await RequireViewer(), PersonId, IsOn));
}
