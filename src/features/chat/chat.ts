import type { ShownMessage } from "@/features/messages/MessageItem";
import type { ApiError } from "@/lib/api";
import type { Message } from "@/lib/api/types";

const MAX_LENGTH = 50_000; // the backend's limit for one message

/** One message sent from this page, and what came back. */
export type Turn = {
  key: string;
  text: string;
  sentAt: string;
  status: "streaming" | "done" | "stopped" | "failed";
  /** Everything received so far. */
  reply: string;
  /** The saved reply, known once it is complete. */
  replyId?: string;
  error?: ApiError | null;
  /** How often it was sent. The backend stores the text every time. */
  attempts: number;
  /** Ids of the messages that were there before it was sent. */
  known: ReadonlySet<string>;
};

/** `turn` is set on the last row of a turn. */
export type Row = ShownMessage & { turn?: Turn };

/**
 * The saved messages and what this page sent, as one conversation without repeats. A turn shows its own text until
 * the saved version is in the list. Then that takes its place under the same key, so nothing on the screen moves.
 */
export function conversation(sessionId: string, saved: Message[], turns: Turn[]): Row[] {
  const rows: Row[] = [...saved];
  let end = rows.length; // where the next turn begins
  for (const [position, turn] of [...turns.entries()].reverse()) {
    // The same text can have been sent before. Those that were answered are certainly saved, and come first.
    const sameText = turns.slice(0, position + 1).filter(({ text }) => text === turn.text);
    const answered = sameText.filter((one) => one !== turn && one.status === "done").length;
    const copies = rows
      .slice(0, end)
      .flatMap((row, i) => (row.role === "user" && row.content === turn.text && !sameText[0].known.has(row.id) ? [i] : []))
      .slice(answered)
      .filter((i) => !turn.known.has(rows[i].id))
      .slice(-turn.attempts);
    const next = copies.length ? copies.at(-1)! + 1 : end;

    let savedReply = -1;
    if (turn.status === "done") {
      savedReply = rows.findIndex(({ id }) => id === turn.replyId);
    } else if (turn.status !== "streaming" && copies.length && next < end) {
      // A reply that broke off is saved as far as the server got. It has no id here, so go by place and text.
      const { role, content } = rows[next];
      if (role === "assistant" && content.startsWith(turn.reply)) savedReply = next;
    }

    const local = { session_id: sessionId, created_at: turn.sentAt };
    const replyKey = `${turn.key}-reply`;
    const hasReply = savedReply >= 0 || turn.status === "streaming" || turn.status === "done" || turn.reply !== "";
    if (savedReply >= 0) {
      rows[savedReply] = { ...rows[savedReply], key: replyKey, turn };
    } else if (hasReply) {
      const isStreaming = turn.status === "streaming";
      rows.splice(end, 0, { ...local, id: replyKey, key: replyKey, role: "assistant", content: turn.reply, isStreaming, turn });
    }

    const askedKey = `${turn.key}-asked`;
    const question: Message = rows[copies[0]] ?? { ...local, id: askedKey, role: "user", content: turn.text };
    const asked: Row = { ...question, key: askedKey, turn: hasReply ? undefined : turn };
    for (const copy of copies.slice(1).reverse()) rows.splice(copy, 1);
    if (copies.length) end = copies[0];
    rows.splice(end, copies.length ? 1 : 0, asked);
  }
  return rows;
}

/** Why this text can't be sent, or null when it can. Blank text is handled by the Send button. */
export function messageProblem(text: string): string | null {
  const length = [...text.trim()].length; // counts an emoji as one character, like the backend
  if (length <= MAX_LENGTH) return null;
  return `Use ${MAX_LENGTH.toLocaleString("en")} characters or fewer. This message has ${length.toLocaleString("en")}.`;
}

/** Why there is no (complete) reply. Never the server's own text, which is technical. */
export function failureReason(error: ApiError | null | undefined): string {
  return error?.status === 0
    ? "The connection was lost. Check your internet connection."
    : "Something went wrong on our side. It may work in a moment.";
}
