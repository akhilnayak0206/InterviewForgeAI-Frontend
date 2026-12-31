import type { Page, Route } from "@playwright/test";
import type { Message } from "../src/lib/api/types";
import { ME, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E6-1 (#49): read everything that was said in a session.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}/history`;
const SESSION = {
  id: ID,
  user_id: USER.id,
  title: "Backend engineer at Acme",
  status: "active",
  summary: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
};
const down: MockResponse = { status: 503, json: { detail: "BACKEND TEXT" } };

/** Message `n`, sent `n` minutes after the session started. Odd ones are the interviewer's. */
const message = (n: number, overrides: Partial<Message> = {}): Message => ({
  id: `m${n}`,
  session_id: ID,
  role: n % 2 ? "assistant" : "user",
  content: `Message ${n}.`,
  created_at: new Date(Date.UTC(2026, 2, 4, 12, n)).toISOString(),
  ...overrides,
});
const conversation = (count: number) => Array.from({ length: count }, (_, i) => message(i + 1));

const items = (page: Page) => page.getByRole("list", { name: "Messages" }).locator(":scope > li");
const earlier = (page: Page) => page.getByRole("button", { name: "Load earlier" });
const texts = async (page: Page) =>
  (await items(page).allInnerTexts()).map((text) => Number(/Message (\d+)\./.exec(text)![1]));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const topOf = async (page: Page, text: string) =>
  Math.round(await page.getByText(text, { exact: true }).evaluate((element) => element.getBoundingClientRect().top));

/** Opens History over `messages` (oldest first), paged newest first like the backend. `before` can delay or fail a page. */
async function open(
  page: Page,
  messages: Message[],
  before?: (pageNumber: number, route: Route) => MockResponse | void | Promise<MockResponse | void>,
) {
  const requested: number[] = [];
  await mockApi(page, {
    ...ME,
    [`GET /sessions/${ID}`]: { json: SESSION },
    "GET /documents/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
    [`GET /sessions/${ID}/messages/`]: async (route) => {
      const params = new URL(route.request().url()).searchParams;
      const number = Number(params.get("page"));
      const size = Number(params.get("page_size"));
      requested.push(number);
      const reply = await before?.(number, route);
      if (reply) return reply;
      const newestFirst = [...messages].reverse();
      const found = newestFirst.slice((number - 1) * size, number * size);
      return { json: { items: found, total: messages.length, page: number, page_size: size } };
    },
  });
  await page.goto(PATH);
  return requested;
}

test.use({ timezoneId: "UTC" });
test.beforeEach(({ signedIn }) => void signedIn);

test("shows messages oldest at the top, each with who said it and when", async ({ page }) => {
  await open(page, conversation(3));
  await expect(items(page)).toHaveText([
    /^Interviewer · Mar 4, 2026, 12:01\sPMMessage 1\.$/,
    /^You · Mar 4, 2026, 12:02\sPMMessage 2\.$/,
    /^Interviewer · Mar 4, 2026, 12:03\sPMMessage 3\.$/,
  ]);
  await expect(page.getByRole("heading", { level: 2, name: "History" })).toBeVisible();
  await expect(page.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");
  await expect(earlier(page)).toHaveCount(0);
});

test("system messages are left out", async ({ page }) => {
  await open(page, [message(1, { role: "system", content: "SECRET PROMPT" }), message(2)]);
  await expect(items(page)).toHaveCount(1);
  await expect(page.getByText("SECRET PROMPT")).toHaveCount(0);
});

test("over 50: latest first, Load earlier adds older ones and ends", async ({ page }) => {
  const requested = await open(page, conversation(120));
  await expect(items(page)).toHaveCount(50);
  expect(await texts(page)).toEqual(range(71, 120));
  await earlier(page).click();
  await expect(items(page)).toHaveCount(100);
  await earlier(page).click();
  await expect(items(page)).toHaveCount(120);
  expect(await texts(page)).toEqual(range(1, 120));
  await expect(earlier(page)).toHaveCount(0);
  expect(requested).toEqual([1, 2, 3]);
});

test("messages added in between: no repeats, nothing missing", async ({ page }) => {
  const messages = conversation(70);
  await open(page, messages);
  await expect(items(page)).toHaveCount(50);
  messages.push(message(71), message(72), message(73));
  await earlier(page).click();
  await expect(items(page)).toHaveCount(70);
  expect(await texts(page)).toEqual(range(1, 70));
});

for (const [name, scroll] of [["at the top of the page", 0], ["scrolled down", 230]] as const) {
  test(`Load earlier does not move what I am reading (${name})`, async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const messages = conversation(100);
    messages[10].content = "```python\nprint('late highlighting')\n```\n\n- a\n- b";
    await open(page, messages, async (number) => {
      if (number === 2) await held;
    });
    await expect(items(page)).toHaveCount(50);
    // Pressed without scrolling: Playwright's own click would scroll the button into view.
    await page.evaluate((y) => window.scrollTo(0, y), scroll);
    await earlier(page).evaluate((button: HTMLButtonElement) => button.click());
    await expect(earlier(page)).toBeDisabled();
    // Reading on while it loads must not matter.
    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll + 100);
    const before = await topOf(page, "Message 54.");
    release();
    await expect(items(page)).toHaveCount(100);
    await page.waitForTimeout(500); // late layout, such as code highlighting
    expect(Math.abs((await topOf(page, "Message 54.")) - before)).toBeLessThanOrEqual(1);
  });
}

test("keyboard: after Load earlier the focus is on the message I was at", async ({ page }) => {
  await open(page, conversation(60));
  await earlier(page).focus();
  await page.keyboard.press("Enter");
  await expect(items(page)).toHaveCount(60);
  await expect(items(page).nth(10)).toBeFocused();
  await expect(items(page).nth(10)).toBeInViewport();
});

test("Load earlier fails: what is there stays, and Try again works", async ({ page }) => {
  let up = false;
  await open(page, conversation(60), (number) => (number === 2 && !up ? down : undefined));
  await earlier(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load earlier messages." })).toBeVisible();
  await expect(items(page)).toHaveCount(50);
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  await page.screenshot({ path: "test-results/history-earlier-failed.png" });
  up = true;
  await retry.click();
  await expect(items(page)).toHaveCount(60);
});

test("no messages: a helpful empty state", async ({ page }) => {
  await open(page, []);
  await expect(page.getByText("No messages yet")).toBeVisible();
  await expect(page.getByText("The interviewer's questions and your answers will appear here")).toBeVisible();
});

test("interviewer messages are formatted, my own text is exactly as typed", async ({ page }) => {
  const typed = "First line\n\n  - not a list\n**not bold** <b>not html</b>";
  await open(page, [
    message(1, {
      content: "## Report\n\n- **Clear** answers\n- Good depth\n\n| Topic | Score |\n|---|---|\n| SQL | 80 |\n\n```sql\nSELECT 1;\n```",
    }),
    message(2, { content: typed }),
  ]);
  const report = items(page).first();
  await expect(report.getByRole("heading", { name: "Report" })).toBeVisible();
  await expect(report.getByRole("listitem")).toHaveCount(2);
  await expect(report.getByRole("cell", { name: "SQL" })).toBeVisible();
  await expect(report.locator("code")).toContainText("SELECT 1;");
  const mine = items(page).nth(1).locator("p").last();
  expect(await mine.innerText()).toBe(typed);
  await expect(items(page).nth(1).getByRole("listitem")).toHaveCount(0);
});

test("a long message is shortened, Show all and Show less", async ({ page }) => {
  const resume = Array.from({ length: 80 }, (_, i) => `Resume line ${i + 1}`).join("\n");
  const report = "A sentence of the final report. ".repeat(150);
  await open(page, [message(2, { content: resume }), message(3, { content: report }), message(4, { content: "One\nTwo" })]);
  await expect(page.getByRole("button", { name: "Show all" })).toHaveCount(1);
  const height = async () => (await items(page).first().boundingBox())!.height;
  expect(await height()).toBeLessThan(400);
  await page.getByRole("button", { name: "Show all" }).click();
  expect(await height()).toBeGreaterThan(1500);
  const less = page.getByRole("button", { name: "Show less" });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await less.click();
  expect(await height()).toBeLessThan(400);
  await expect(items(page).first().getByText("You")).toBeInViewport();
});

test("tabbing to a link in the hidden part of a long message shows it", async ({ page }) => {
  const content = `${"Long advice. ".repeat(700)}\n\n[Read more](https://example.com/more)`;
  await open(page, [message(1, { content })]);
  await page.getByRole("link", { name: "History" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Read more" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Show less" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Read more" })).toBeInViewport();
});

test("loading, then a failure with Try again", async ({ page, shot }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let up = false;
  await open(page, conversation(2), async () => {
    await held;
    return up ? undefined : down;
  });
  await expect(page.getByRole("status").filter({ hasText: "Loading messages" })).toBeVisible();
  await expect(page.getByText("No messages yet")).toHaveCount(0);
  await shot("loading");
  release();
  await expect(page.getByRole("alert").filter({ hasText: "Could not load your messages." })).toBeVisible();
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await shot("load-failed");
  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(items(page)).toHaveCount(2);
});

test("coming back to History shows messages added meanwhile", async ({ page }) => {
  const messages = conversation(2);
  await open(page, messages);
  await expect(items(page)).toHaveCount(2);
  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  messages.push(message(3));
  await page.getByRole("link", { name: "History" }).click();
  await expect(items(page)).toHaveCount(3);
});

test("Load earlier during a refresh keeps the newest messages too", async ({ page }) => {
  const messages = conversation(60);
  let release = () => {};
  let held: Promise<void> | undefined = undefined;
  await open(page, messages, async () => held);
  await expect(items(page)).toHaveCount(50);
  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  messages.push(message(61));
  held = new Promise((resolve) => (release = resolve));
  await page.getByRole("link", { name: "History" }).click();
  await earlier(page).click();
  release();
  await expect(items(page)).toHaveCount(61);
  expect(await texts(page)).toEqual(range(1, 61));
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone (${colorScheme}): long words, wide code and table, blank text`, async ({ page, shot }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    await open(page, [
      message(1, {
        content: `| ${"Column | ".repeat(8)}\n|${"---|".repeat(8)}\n| ${"wide value | ".repeat(8)}\n\n\`\`\`\n${"x".repeat(200)}\n\`\`\`\n\n${"I".repeat(300)}`,
      }),
      message(2, { content: "W".repeat(400) }),
      message(4, { content: "   " }),
    ]);
    await expect(items(page)).toHaveCount(3);
    await expect(items(page).last()).toContainText("Empty message");
    expect(await overflow(page)).toBe(0);
    await shot(`phone-${colorScheme}`);
  });
}
