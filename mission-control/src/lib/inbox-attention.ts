import type { InboxMessage } from "./types";

export function isOwnerRelevantUnreadMessage(message: InboxMessage): boolean {
  if (message.status !== "unread") return false;
  if (message.to === "me") return true;
  return message.type === "report" || message.type === "question" || message.type === "approval";
}

export function ownerRelevantUnreadMessages(messages: InboxMessage[]): InboxMessage[] {
  return messages.filter(isOwnerRelevantUnreadMessage);
}
