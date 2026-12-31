"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StreamingText } from "@/components/ui/streaming-text";

const ANSWER = `### Feedback on your answer

You explained **why** the index helps, which most candidates skip. The weak spot was the *trade-off*: every index also slows down writes, and you did not mention it.

1. Name the query you are speeding up.
2. Say what the index costs:
   - extra disk space
   - slower \`INSERT\` and \`UPDATE\`
3. Check the plan before and after.

\`\`\`sql
-- Confirm the planner really uses it
EXPLAIN ANALYZE SELECT id, title, created_at FROM interview_sessions WHERE user_id = 42 AND status = 'completed' ORDER BY created_at DESC LIMIT 20;
\`\`\`

| Skill | Score |
| --- | --- |
| Reasoning | 8 / 10 |
| Trade-offs | 5 / 10 |

> Next time, open with the trade-off.

Read more in the [PostgreSQL docs](https://www.postgresql.org/docs/current/indexes.html).`;

const UNSAFE = `Raw HTML stays text: <b id="unsafe-html">bold</b> <img src="x" onerror="window.__unsafe = 1">

<script>window.__unsafe = 1</script>

<iframe src="https://example.com"></iframe>

A [script link](javascript:window.__unsafe=1), a [data link](data:text/html,hello) and an image: ![tracker](https://example.com/pixel.png)`;

const LISTS = `- A list item that is long enough to need a second line on every screen, also on a wide one, so that you can see where that second line starts.
  - A nested item that is long enough to need a second line too, because feedback often has a point with details under it, like this.
    1. And a numbered one inside that, again with enough words to need a second line on every screen, even on a wide one like this.
- Short item

9. A numbered item that is long enough to need a second line on every screen, also on a wide one, so that you can see where it starts.
10. Two digits, and again long enough to need a second line on every screen, also on a wide one, so that you can see where it starts.`;

// Pieces of about one word, like the tokens the backend sends.
const TOKENS = ANSWER.match(/\s*\S{1,6}/g) ?? [];

export function StreamingDemo() {
  const [count, setCount] = useState(0);
  const [running, setRunning] = useState(false);
  const isStreaming = running && count < TOKENS.length;

  useEffect(() => {
    if (!isStreaming) return;
    const timer = setInterval(() => setCount((n) => n + 1), 40);
    return () => clearInterval(timer);
  }, [isStreaming]);

  return (
    <>
      <div>
        <Button
          variant="secondary"
          onClick={() => {
            setCount(0);
            setRunning(true);
          }}
        >
          {running ? "Replay" : "Start"}
        </Button>
      </div>
      <Card className="p-lg">
        <div data-testid="stream">
          <StreamingText text={TOKENS.slice(0, count).join("")} isStreaming={isStreaming} />
        </div>
      </Card>
      <Card className="p-lg">
        <div data-testid="lists">
          <StreamingText text={LISTS} isStreaming={false} />
        </div>
      </Card>
      <p className="text-sm text-muted">Unsafe input: HTML, script links and images from the model must do nothing.</p>
      <Card className="p-lg">
        <div data-testid="unsafe">
          <StreamingText text={UNSAFE} isStreaming={false} />
        </div>
      </Card>
    </>
  );
}
