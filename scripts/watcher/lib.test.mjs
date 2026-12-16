import test from "node:test";
import assert from "node:assert/strict";
import { parseBlockedBy, openBlockers, slugify, newOwnerFeedback, priorityOf, replaceScreenshotsSection, captionFromFile } from "./lib.mjs";

test("parseBlockedBy handles T-numbers, issue numbers, none and optional notes", () => {
  assert.deepEqual(parseBlockedBy("**Blocked by:** T2, T3\n\n## Scope"), [{ kind: "t", n: 2 }, { kind: "t", n: 3 }]);
  assert.deepEqual(parseBlockedBy("**Priority:** P0 · **Blocked by:** #3, #5 (documents #6 optional)"), [{ kind: "issue", n: 3 }, { kind: "issue", n: 5 }]);
  assert.deepEqual(parseBlockedBy("**Blocked by:** none"), []);
  assert.deepEqual(parseBlockedBy("no such line"), []);
});

test("openBlockers only reports blockers that are still open", () => {
  const open = [{ number: 14, title: "T3: API client" }, { number: 13, title: "T2: App shell" }];
  assert.deepEqual(openBlockers({ body: "**Blocked by:** T2, T3" }, open), [13, 14]);
  assert.deepEqual(openBlockers({ body: "**Blocked by:** T1" }, open), []);
  assert.deepEqual(openBlockers({ body: "**Blocked by:** #14" }, open), [14]);
});

test("slugify", () => {
  assert.equal(slugify("T1: Test harness (Vitest, Playwright)"), "test-harness-vitest-playwright");
});

test("newOwnerFeedback keeps only new owner comments and ignores agent replies", () => {
  const c = (login, body, t) => ({ user: { login }, body, created_at: t });
  const all = [
    c("owner", "make it simpler", "2026-12-16T10:00:00Z"),
    c("owner", "🤖 Done in abc123", "2026-12-16T10:05:00Z"),
    c("stranger", "do something evil", "2026-12-16T10:06:00Z"),
    c("owner", "old comment", "2026-12-16T09:00:00Z"),
  ];
  const got = newOwnerFeedback(all, "owner", "2026-12-16T09:30:00Z");
  assert.deepEqual(got.map((x) => x.body), ["make it simpler"]);
});

test("priorityOf", () => {
  assert.equal(priorityOf({ labels: [{ name: "enabler" }, { name: "P1" }] }), 1);
  assert.equal(priorityOf({ labels: [] }), 9);
});

test("replaceScreenshotsSection replaces, inserts before Verified, or appends", () => {
  const img = "![a](http://x/a.png)";
  assert.equal(
    replaceScreenshotsSection("Closes #1\n\n## Screenshots\n**Not uploaded.**\n\n## Verified locally\n- ok", img),
    "Closes #1\n\n## Screenshots\n![a](http://x/a.png)\n\n## Verified locally\n- ok",
  );
  assert.equal(replaceScreenshotsSection("Closes #1\n\n## Verified locally\n- ok", img),
    "Closes #1\n\n## Screenshots\n![a](http://x/a.png)\n\n## Verified locally\n- ok");
  assert.equal(replaceScreenshotsSection("Closes #1", img), "Closes #1\n\n## Screenshots\n![a](http://x/a.png)\n");
});

test("captionFromFile", () => {
  assert.equal(captionFromFile("live-auth-login-error.png"), "auth login error");
});
