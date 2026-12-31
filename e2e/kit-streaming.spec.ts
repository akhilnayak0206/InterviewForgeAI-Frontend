import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// T8 (#19): StreamingText on /kit. The page clock is stopped, so every test decides how many tokens have arrived.
const TOKEN_MS = 40;
const stream = (page: Page) => page.getByTestId("stream");
const tokens = (page: Page, count: number) => page.clock.runFor(TOKEN_MS * count);

/** Adds tokens one by one until the text contains `text`. */
async function streamUntil(page: Page, text: string) {
  for (let i = 0; i < 300; i++) {
    if ((await stream(page).innerText()).includes(text)) return;
    await tokens(page, 1);
  }
  throw new Error(`"${text}" never arrived`);
}

/** How many carets are painted anywhere in the text. */
const carets = (page: Page) =>
  stream(page).evaluate(
    (root) => [...root.querySelectorAll("*")].filter((el) => getComputedStyle(el, "::after").content.includes("▋")).length,
  );

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const start = Date.now();
  await page.clock.install({ time: start });
  await page.goto("/kit");
  await page.clock.pauseAt(start + 3_600_000); // before Start: until here the clock runs
  await page.getByRole("button", { name: "Start" }).click();
});

test.afterEach(() => expect(errors).toEqual([]));

for (const width of [1280, 375]) {
  test(`text grows token by token and nothing already on screen moves (${width}px wide)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    // Top of each block, total height and length, measured after every token.
    const measure = () =>
      stream(page).evaluate((root) => {
        const top = root.getBoundingClientRect().top;
        const markdown = root.querySelector<HTMLElement>(".streaming-text")!;
        const blocks = [...markdown.children];
        // The card, not the text box: margins at the bottom of the text only show up there.
        const cardHeight = () => root.parentElement!.getBoundingClientRect().height;
        const height = cardHeight();
        const caret = markdown.style.getPropertyValue("--streamdown-caret");
        markdown.style.setProperty("--streamdown-caret", "none");
        const heightWithoutCaret = cardHeight();
        if (caret) markdown.style.setProperty("--streamdown-caret", caret);
        else markdown.style.removeProperty("--streamdown-caret");
        return {
          // An empty new block may show the caret alone on its line: the text is about to land there.
          caretHeight: blocks.at(-1)?.textContent ? height - heightWithoutCaret : 0,
          tops: blocks.map((el) => Math.round(el.getBoundingClientRect().top - top)),
          height,
          length: root.textContent!.length,
        };
      });
    let before = await measure();
    const start = before.length;
    let growths = 0;
    for (let i = 0; i < 160; i++) {
      await tokens(page, 1);
      const now = await measure();
      // The last block may still change type (a "|" line becomes a table), so compare the ones before it.
      const settled = before.tops.slice(0, -1);
      expect(now.tops.slice(0, settled.length), `token ${i}`).toEqual(settled);
      expect(now.height, `height at token ${i}`).toBeGreaterThanOrEqual(before.height - 0.5);
      expect(now.caretHeight, `space taken by the caret at token ${i}`).toBe(0);
      if (now.length > before.length) growths++;
      before = now;
    }
    expect(start).toBeLessThan(10);
    expect(growths).toBeGreaterThan(80);
    await expect(stream(page)).toContainText("PostgreSQL docs");
  });
}

test("half a list, an open code fence and a half table render as real elements", async ({ page, shot }) => {
  await streamUntil(page, "extra disk");
  await expect(stream(page).getByRole("listitem").filter({ hasText: "Name the query" })).toBeVisible();
  await expect(stream(page).getByRole("listitem").filter({ hasText: /^extra disk/ })).toBeVisible();
  await shot("mid-stream");

  await streamUntil(page, "EXPLAIN ANALYZE SELECT");
  await expect(stream(page).locator("pre")).toContainText("EXPLAIN ANALYZE SELECT");
  await expect(stream(page)).not.toContainText("```");
  await shot("mid-code");

  await streamUntil(page, "Reasoning");
  await expect(stream(page).getByRole("table")).toContainText("Reasoning");
});

test("the caret follows the text while streaming and is gone when it ends", async ({ page, shot }) => {
  for (const text of ["Feedback", "candidates", "Name the", "extra disk", "Check the", "open with", "Read more"]) {
    await streamUntil(page, text);
    expect(await carets(page), `caret at "${text}"`).toBe(1);
  }
  await tokens(page, 200);
  expect(await carets(page)).toBe(0);
  await expect(stream(page).getByRole("link", { name: "PostgreSQL docs" })).toHaveAttribute("rel", "noopener noreferrer");
  await shot("finished");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("dark");

  await page.getByRole("button", { name: "Replay" }).click();
  await streamUntil(page, "Feedback");
  await expect(stream(page)).toHaveText(/^Feedback/);
  expect(await carets(page)).toBe(1);
});

test("HTML, script links and images from the model do nothing", async ({ page }) => {
  const unsafe = page.getByTestId("unsafe");
  await expect(unsafe).toContainText('<b id="unsafe-html">bold</b>');
  await expect(unsafe).toContainText("<script>window.__unsafe = 1</script>");
  await expect(unsafe).toContainText("script link");
  await expect(unsafe.locator("b, script, iframe, img, a")).toHaveCount(0);
  await unsafe.getByText("script link").click();
  expect(await page.evaluate(() => "__unsafe" in window)).toBe(false);
});

test("on a phone a long code line scrolls inside its box, not the page", async ({ page, shot }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await tokens(page, 200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // Really scroll it: some box between the code and the page must move sideways.
  const scrolled = await stream(page)
    .locator("pre")
    .evaluate((pre) => {
      for (let el: Element | null = pre; el && el !== document.body; el = el.parentElement) {
        el.scrollLeft = 200;
        if (el.scrollLeft === 200) return true;
      }
      return false;
    });
  expect(scrolled).toBe(true);
  await page.evaluate(() => document.querySelectorAll("*").forEach((el) => (el.scrollLeft = 0)));
  await shot("phone");
});
