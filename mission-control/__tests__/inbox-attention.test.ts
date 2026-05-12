import { describe, expect, it } from "vitest";
import { ownerRelevantUnreadMessages } from "@/lib/inbox-attention";
import type { InboxMessage } from "@/lib/types";

const baseMessage: InboxMessage = {
  id: "msg_1",
  from: "system",
  to: "developer",
  type: "delegation",
  taskId: null,
  subject: "Delegated",
  body: "",
  status: "unread",
  createdAt: "2026-05-12T00:00:00.000Z",
  readAt: null,
};

function message(overrides: Partial<InboxMessage>): InboxMessage {
  return { ...baseMessage, ...overrides };
}

describe("ownerRelevantUnreadMessages", () => {
  it("does not treat agent delegation notices as owner-unread inbox work", () => {
    const messages = [
      message({ id: "agent-delegation", to: "infra-engineer", type: "delegation" }),
      message({ id: "owner-task", to: "me", type: "delegation" }),
      message({ id: "agent-report", to: "developer", type: "report" }),
      message({ id: "archived-owner", to: "me", status: "archived" }),
    ];

    expect(ownerRelevantUnreadMessages(messages).map((item) => item.id)).toEqual([
      "owner-task",
      "agent-report",
    ]);
  });
});
