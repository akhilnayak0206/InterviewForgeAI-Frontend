import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import type { Message } from "@/lib/api/types";
import { conversation, failureReason, messageProblem, type Turn } from "./chat";

const saved = (id: string, role: Message["role"], content: string): Message => ({
  id,
  session_id: "s",
  role,
  content,
  created_at: "2026-01-01T00:00:00Z",
});
const turn = (overrides: Partial<Turn> = {}): Turn => ({
  key: "sent-0",
  text: "Hi",
  sentAt: "2026-01-01T00:00:00Z",
  status: "done",
  reply: "Hello there",
  replyId: "a1",
  attempts: 1,
  known: new Set(["old"]),
  ...overrides,
});
/** "key or id: text", with a * on the row that carries the turn. */
const show = (messages: Message[], turns: Turn[]) =>
  conversation("s", messages, turns).map(
    (row) => `${row.key ?? row.id}: ${row.content}${row.turn ? "*" : ""}${row.isStreaming ? "…" : ""}`,
  );
const old = saved("old", "user", "Hi"); // the same text as in the turn, from before
const u1 = saved("u1", "user", "Hi");
const a1 = saved("a1", "assistant", "Hello there");

describe("conversation", () => {
  it("keeps the same rows from sending to saved", () => {
    const rows = ["old: Hi", "sent-0-asked: Hi", "sent-0-reply: Hello there*"];
    expect(show([old], [turn({ status: "streaming", reply: "" })])).toEqual([...rows.slice(0, 2), "sent-0-reply: *…"]);
    // The list was refreshed in the middle: the question is saved already, the reply is not.
    expect(show([old, u1], [turn({ status: "streaming", reply: "He" })])).toEqual([...rows.slice(0, 2), "sent-0-reply: He*…"]);
    expect(show([old], [turn()])).toEqual(rows);
    expect(show([old, u1], [turn()])).toEqual(rows);
    expect(show([old, u1, a1], [turn()])).toEqual(rows);
    expect(conversation("s", [old, u1, a1], [turn()]).map(({ id }) => id)).toEqual(["old", "u1", "a1"]);
  });

  it("a reply that broke off is matched with the saved part, which can be longer", () => {
    for (const status of ["stopped", "failed"] as const) {
      const cut = turn({ status, reply: "Hello", replyId: undefined });
      expect(show([old, u1], [cut])).toEqual(["old: Hi", "sent-0-asked: Hi", "sent-0-reply: Hello*"]);
      expect(show([old, u1, a1], [cut])).toEqual(["old: Hi", "sent-0-asked: Hi", "sent-0-reply: Hello there*"]);
    }
  });

  it("without a reply, the turn is on the question, whether it was saved or not", () => {
    const failed = turn({ status: "failed", reply: "", replyId: undefined });
    expect(show([old], [failed])).toEqual(["old: Hi", "sent-0-asked: Hi*"]);
    expect(show([old, u1], [failed])).toEqual(["old: Hi", "sent-0-asked: Hi*"]);
  });

  it("sent again: stored twice, shown once", () => {
    const again = turn({ attempts: 2, replyId: "a2", reply: "Yes?" });
    const u2 = saved("u2", "user", "Hi");
    const a2 = saved("a2", "assistant", "Yes?");
    const rows = ["old: Hi", "sent-0-asked: Hi", "sent-0-reply: Yes?*"];
    expect(show([old, u1], [again])).toEqual(rows);
    expect(show([old, u1, u2, a2], [again])).toEqual(rows);
    expect(show([old, u2, a2], [again])).toEqual(rows); // the first attempt never reached the server
    // The server answered the first attempt after all: both answers are there.
    expect(show([old, u1, a1, u2, a2], [again])).toEqual(["old: Hi", "sent-0-asked: Hi", "a1: Hello there", "sent-0-reply: Yes?*"]);
  });

  it("the same text twice on purpose is shown twice, also when only a part is saved", () => {
    const second = turn({ key: "sent-1", replyId: "a2", reply: "Again", known: new Set(["old"]) });
    const u2 = saved("u2", "user", "Hi");
    const a2 = saved("a2", "assistant", "Again");
    const rows = ["old: Hi", "sent-0-asked: Hi", "sent-0-reply: Hello there*", "sent-1-asked: Hi", "sent-1-reply: Again*"];
    for (const list of [[old], [old, u1], [old, u1, a1], [old, u1, a1, u2], [old, u1, a1, u2, a2]]) {
      expect(show(list, [turn(), second])).toEqual(rows);
      const known = new Set(["old", "u1"]); // the first question was already in the list
      if (list.includes(u1)) expect(show(list, [turn(), { ...second, known }])).toEqual(rows);
    }
  });

  it("a message that never arrived stays before the later ones", () => {
    const lost = turn({ text: "Lost", status: "failed", reply: "", replyId: undefined });
    expect(show([old, u1, a1], [lost, turn({ key: "sent-1" })])).toEqual([
      "old: Hi",
      "sent-0-asked: Lost*",
      "sent-1-asked: Hi",
      "sent-1-reply: Hello there*",
    ]);
  });
});

it("messageProblem: up to 50,000 characters, without the spaces around them", () => {
  expect(messageProblem(` ${"😀".repeat(50_000)} `)).toBeNull();
  expect(messageProblem("a".repeat(50_001))).toMatch(/50,000 characters or fewer\. This message has 50,001/);
});

it("failureReason: never the server's text", () => {
  expect(failureReason(new ApiError({ status: 0, message: "x" }))).toMatch(/connection was lost/);
  expect(failureReason(new ApiError({ status: 200, message: "TECHNICAL" }))).not.toMatch(/TECHNICAL/);
});
