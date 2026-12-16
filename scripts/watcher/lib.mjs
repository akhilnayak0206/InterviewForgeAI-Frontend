// Pure helpers for the watcher (unit-tested with `node --test scripts/watcher`).

export const BOT_PREFIX = "🤖";

/** Reads the "Blocked by:" line of an issue body → [{kind:'issue'|'t', n}]. Text in parentheses is ignored (e.g. "(optional)"). */
export function parseBlockedBy(body = "") {
  const line = body.split("\n").find((l) => /blocked by:?\*?\*?:?/i.test(l));
  if (!line) return [];
  const text = line.replace(/\([^)]*\)/g, "").replace(/^.*?blocked by:?\*{0,2}:?\*{0,2}/i, "");
  const out = [];
  for (const m of text.matchAll(/#(\d+)|\bT(\d+)\b/g)) {
    out.push(m[1] ? { kind: "issue", n: Number(m[1]) } : { kind: "t", n: Number(m[2]) });
  }
  return out;
}

/** Which of an issue's blockers are still open? `openIssues` = all open issues [{number,title}]. */
export function openBlockers(issue, openIssues) {
  const blockers = parseBlockedBy(issue.body);
  const open = [];
  for (const b of blockers) {
    const hit = b.kind === "issue"
      ? openIssues.find((i) => i.number === b.n)
      : openIssues.find((i) => new RegExp(`^T${b.n}:`).test(i.title));
    if (hit) open.push(hit.number);
  }
  return open;
}

export function slugify(title) {
  return title.toLowerCase().replace(/^[a-z]\d+:\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

/** Owner comments that the agent has not yet seen. Agent replies start with BOT_PREFIX and are ignored (prevents loops). */
export function newOwnerFeedback(comments, owner, sinceIso) {
  return comments.filter(
    (c) => c.user?.login === owner && !c.body.trimStart().startsWith(BOT_PREFIX) && (!sinceIso || c.created_at > sinceIso),
  );
}

export function priorityOf(issue) {
  const p = issue.labels.map((l) => l.name).find((n) => /^P[0-2]$/.test(n));
  return p ? Number(p[1]) : 9;
}

/** Replace (or insert) the "## Screenshots" section of a PR body. `markdown` is the new section content. */
export function replaceScreenshotsSection(body = "", markdown) {
  const section = `## Screenshots\n${markdown.trim()}\n`;
  const re = /## Screenshots[\s\S]*?(?=\n## |$)/;
  if (re.test(body)) return body.replace(re, section.trimEnd() + "\n");
  const verified = body.indexOf("## Verified locally");
  if (verified >= 0) return body.slice(0, verified) + section + "\n" + body.slice(verified);
  return body.trimEnd() + "\n\n" + section;
}

export function captionFromFile(file) {
  return file.replace(/\.png$/, "").replace(/^live-/, "").replace(/[-_]+/g, " ");
}
