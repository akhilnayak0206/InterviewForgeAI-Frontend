import type { Page } from "@playwright/test";
import type { Message } from "../src/lib/api/types";
import { ME, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E5-1 (#52): chat with the interviewer.
const ID = "11111111-1111-4111-8111-111111111111";
const PATH = `/sessions/${ID}/chat`;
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

type Reply = {
  content: string;
  push: (event: object) => void;
  end: () => void;
  drop: () => void;
  refuse: (status: number) => void;
};
declare global {
  interface Window {
    chatRequests: Reply[];
  }
}

const items = (page: Page) => page.getByRole("list", { name: "Messages" }).locator(":scope > li");
const field = (page: Page) => page.getByLabel("Your message");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const spoken = (page: Page) => page.locator("form").locator("xpath=preceding-sibling::p[@role='status']");
const position = (page: Page) => page.evaluate(() => window.scrollY);
const fromEnd = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - innerHeight - Math.ceil(scrollY));
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Opens Chat over `count` saved messages. The test writes each reply itself, and saves what the backend would. */
async function open(page: Page, count = 0, reply?: () => MockResponse | void | Promise<MockResponse | void>) {
  const saved: Message[] = [];
  const save = (role: Message["role"], content: string) => {
    const n = saved.length + 1;
    const created_at = new Date(Date.UTC(2026, 2, 4, 12, n)).toISOString();
    saved.push({ id: `m${n}`, session_id: ID, role, content, created_at });
    return `m${n}`;
  };
  for (let n = 1; n <= count; n++) save(n % 2 ? "user" : "assistant", `Message ${n}.`);

  const calls = { messages: 0 };
  await mockApi(page, {
    ...ME,
    [`GET /sessions/${ID}`]: { json: SESSION },
    [`GET /sessions/${ID}/interview`]: { json: { status: "not_started", is_complete: false } },
    "GET /documents/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
    [`GET /sessions/${ID}/messages/`]: async (route) => {
      calls.messages++;
      const early = await reply?.();
      if (early) return early;
      const params = new URL(route.request().url()).searchParams;
      const [number, size] = [Number(params.get("page")), Number(params.get("page_size"))];
      const found = [...saved].reverse().slice((number - 1) * size, number * size);
      return { json: { items: found, total: saved.length, page: number, page_size: size } };
    },
  });
  // A stubbed route can only answer all at once, so the stream itself is replaced inside the page.
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    window.chatRequests = [];
    window.fetch = (input, init) => {
      if (!String(input).endsWith("/chat/stream")) return realFetch(input, init);
      return new Promise((resolve, reject) => {
        let writer!: ReadableStreamDefaultController<Uint8Array>;
        const body = new ReadableStream<Uint8Array>({ start: (controller) => void (writer = controller) });
        const response = new Response(body, { headers: { "content-type": "text/event-stream" } });
        window.chatRequests.push({
          content: JSON.parse(String(init!.body)).content,
          push: (event) => {
            resolve(response);
            writer.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
          },
          end: () => writer.close(),
          drop: () => {
            reject(new TypeError("Failed to fetch"));
            writer.error(new TypeError("network error"));
          },
          refuse: (status) => resolve(new Response('{"detail":"BACKEND TEXT"}', { status })),
        });
        init!.signal!.addEventListener("abort", () => {
          reject(init!.signal!.reason);
          writer.error(init!.signal!.reason);
        });
      });
    };
  });
  await page.goto(PATH);

  const write = (...texts: string[]) =>
    page.evaluate((all) => all.forEach((content) => window.chatRequests.at(-1)!.push({ type: "token", content })), texts);
  return {
    save,
    calls,
    write,
    sent: () => page.evaluate(() => window.chatRequests.map(({ content }) => content)),
    /** Ends the reply the way the backend does: saved first, then `done`. */
    finish: async (text: string) => {
      const id = save("assistant", text);
      await page.evaluate((message_id) => {
        window.chatRequests.at(-1)!.push({ type: "done", message_id });
        window.chatRequests.at(-1)!.end();
      }, id);
    },
    fail: (how: "drop" | "error" | "refuse") =>
      page.evaluate((kind) => {
        const request = window.chatRequests.at(-1)!;
        if (kind === "drop") return request.drop();
        if (kind === "refuse") return request.refuse(500);
        request.push({ type: "error", detail: "BACKEND TEXT" });
        request.end();
      }, how),
    /** Types and sends with Enter, and saves the message like the backend does before it calls the AI. */
    ask: async (text: string) => {
      await field(page).fill(text);
      await field(page).press("Enter");
      await expect(items(page).last()).toContainText("Writing…");
      save("user", text);
    },
  };
}

test.use({ timezoneId: "UTC" });
test.beforeEach(({ signedIn }) => void signedIn);

test("my message appears at once and the reply is written as it arrives", async ({ page, shot }) => {
  const chat = await open(page, 2);
  await expect(items(page)).toHaveCount(2);
  await field(page).fill("What is an index?");
  await button(page, "Send").click();
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).nth(2)).toContainText(/^You · .*What is an index\?$/);
  await expect(items(page).nth(3)).toContainText("Writing…");
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toBeFocused();
  await shot("waiting");
  chat.save("user", "What is an index?");
  await chat.write("An **index** ");
  await expect(items(page).nth(3).locator("[data-streamdown=strong]")).toHaveText("index");
  await expect(items(page).nth(3)).not.toContainText("Writing…");
  await chat.write("makes ", "reads faster.");
  await expect(items(page).nth(3)).toContainText("An index makes reads faster.");
  await shot("being-written");
  await chat.finish("An **index** makes reads faster.");
  await expect(button(page, "Stop")).toHaveCount(0);
  await expect(items(page)).toHaveCount(4);
  expect(await chat.sent()).toEqual(["What is an index?"]);
});

test("the saved messages take over without repeats, a new element or a jump", async ({ page }) => {
  let release = () => {};
  let held: Promise<void> | undefined = undefined;
  const text = `Try this:\n\n\`\`\`sql\nSELECT 1;\n\`\`\`\n\n${"More advice. ".repeat(200)}`;
  const chat = await open(page, 12, async () => held);
  await expect(items(page)).toHaveCount(12);
  await chat.ask("Show me SQL");
  await chat.write(text);
  held = new Promise((resolve) => (release = resolve));
  const calls = chat.calls.messages;
  await chat.finish(text);
  await expect.poll(() => chat.calls.messages).toBe(calls + 1);
  await page.waitForTimeout(500);
  await items(page).last().evaluate((item) => item.setAttribute("data-same", "yes"));
  const [scroll, box] = [await position(page), await items(page).last().boundingBox()];
  release();
  await expect(items(page).last()).toContainText("Mar 4, 2026, 12:14"); // the saved time
  await page.waitForTimeout(300);
  await expect(items(page)).toHaveCount(14);
  await expect(items(page).last()).toHaveAttribute("data-same", "yes");
  expect(await position(page)).toBe(scroll);
  expect(await items(page).last().boundingBox()).toEqual(box);
});

test("opens at the latest message, with the interview part too, in order", async ({ page }) => {
  const chat = await open(page, 60);
  await expect(items(page)).toHaveCount(50);
  await expect(items(page).first()).toContainText("Message 11.");
  await expect(items(page).last()).toContainText("Message 60.");
  await expect(items(page).last()).toBeInViewport();
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);

  // Also when coming back to the tab. The list then holds the newest 50, so the oldest one leaves it.
  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  chat.save("user", "Said elsewhere.");
  await page.getByRole("link", { name: "Chat" }).click();
  await expect(items(page).last()).toContainText("Said elsewhere.");
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
});

test("a full list: my message and the reply push out the oldest, and the end stays in view", async ({ page }) => {
  const chat = await open(page, 60);
  await expect(items(page)).toHaveCount(50);
  await chat.ask("One more");
  await chat.write("Sure.");
  await chat.finish("Sure.");
  await expect(items(page).first()).toContainText("Message 13.");
  await expect(items(page).last()).toContainText("Sure.");
  await page.waitForTimeout(200);
  expect(await fromEnd(page)).toBeLessThanOrEqual(1);
});

test("Load earlier keeps the reading position", async ({ page }) => {
  await open(page, 100);
  await expect(items(page)).toHaveCount(50);
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -20_000);
  await expect.poll(() => position(page)).toBe(0);
  const top = async () => (await page.getByText("Message 54.", { exact: true }).boundingBox())!.y;
  const before = await top();
  await button(page, "Load earlier").click();
  await expect(items(page)).toHaveCount(100);
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});

test("follows new text only while I am at the end", async ({ page }) => {
  const chat = await open(page, 30);
  await expect(items(page)).toHaveCount(30);
  await chat.ask("Tell me a lot");
  const line = "A line of the reply.\n\n";
  await chat.write(line.repeat(15));
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);

  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -30); // even a little
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(20);
  const reading = await position(page);
  for (let i = 0; i < 5; i++) await chat.write(line.repeat(5));
  await expect(items(page).last().locator("p")).toHaveCount(1 + 40);
  await page.waitForTimeout(200);
  expect(await position(page)).toBe(reading);

  await page.mouse.wheel(0, 20_000);
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
  await chat.write(line.repeat(15));
  await expect(items(page).last().locator("p")).toHaveCount(1 + 55);
  await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);

  // Not pulled down at the end either.
  await page.mouse.wheel(0, -600);
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(500);
  const later = await position(page);
  await chat.finish(line.repeat(55));
  await expect(button(page, "Stop")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await position(page)).toBe(later);
});

test("Stop ends the reply, what arrived stays, and I can go on", async ({ page, shot }) => {
  const chat = await open(page);
  await chat.ask("Explain queues");
  await chat.write("A queue holds");
  await expect(items(page).last()).toContainText("A queue holds");
  await button(page, "Stop").click();
  await expect(items(page).last()).toContainText("A queue holds");
  await expect(page.getByText("Stopped here.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(spoken(page)).toHaveText("The reply was stopped.");
  await shot("stopped");
  chat.save("assistant", "A queue holds"); // the backend saves it a moment later
  await chat.ask("Go on");
  await chat.write("work for later.");
  await chat.finish("work for later.");
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).nth(1)).toContainText("A queue holds");
  await expect(items(page).nth(3)).toContainText("work for later.");
});

for (const how of ["drop", "error", "refuse"] as const) {
  test(`no reply (${how}): says why, and Send again shows the message once`, async ({ page, shot }) => {
    const chat = await open(page, 2);
    await chat.ask("Are you there?");
    await field(page).fill("My next question");
    await chat.fail(how);
    const alert = items(page).last().getByRole("alert");
    await expect(alert).toContainText("No reply.");
    await expect(alert).toContainText(how === "drop" ? "The connection was lost." : "Something went wrong on our side.");
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    await expect(items(page)).toHaveCount(3);
    await expect(field(page)).toHaveValue("My next question");
    if (how !== "refuse") await shot(`failed-${how}`);

    await button(page, "Send again").click();
    await expect(items(page).last()).toContainText("Writing…");
    chat.save("user", "Are you there?"); // stored a second time
    await chat.write("Yes.");
    await chat.finish("Yes.");
    await expect(items(page).last()).toContainText("12:05"); // both copies are in the list now
    await expect(items(page)).toHaveCount(4);
    await expect(page.getByText("Are you there?")).toHaveCount(1);
    await expect(alert).toHaveCount(0);
    expect(await chat.sent()).toEqual(["Are you there?", "Are you there?"]);
    await expect(field(page)).toHaveValue("My next question");
  });
}

for (const how of ["drop", "error"] as const) {
  test(`breaks off halfway (${how}): the part stays with a note`, async ({ page, shot }) => {
    const chat = await open(page);
    await chat.ask("Explain caching");
    await chat.write("A cache keeps");
    await expect(items(page).last()).toContainText("A cache keeps");
    chat.save("assistant", "A cache keeps");
    await chat.fail(how);
    await expect(items(page)).toHaveCount(2);
    await expect(items(page).last()).toContainText("A cache keeps");
    await expect(items(page).last().getByRole("alert")).toContainText("The reply broke off here.");
    await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
    if (how === "drop") await shot("broke-off");
    await chat.ask("Go on");
    await expect(items(page)).toHaveCount(4);
  });
}

test("Enter sends, Shift+Enter makes a new line, empty can't be sent", async ({ page }) => {
  const chat = await open(page);
  await expect(button(page, "Send")).toBeDisabled();
  await field(page).fill("  \n ");
  await expect(button(page, "Send")).toBeDisabled();
  await field(page).press("Enter");
  expect(await chat.sent()).toEqual([]);

  await field(page).fill("");
  await page.keyboard.type("One");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Two");
  await expect(field(page)).toHaveValue("One\nTwo");
  expect(await chat.sent()).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(chat.sent).toEqual(["One\nTwo"]);
  expect(await items(page).first().locator("p").last().innerText()).toBe("One\nTwo");
});

test("never sent twice: double click, Enter twice, Enter while the reply is written", async ({ page }) => {
  const chat = await open(page);
  await field(page).fill("Once");
  await button(page, "Send").dblclick();
  await expect(button(page, "Stop")).toBeVisible(); // the second click did not stop it
  await field(page).fill("Next");
  await field(page).press("Enter");
  await expect(field(page)).toHaveValue("Next");
  expect(await chat.sent()).toEqual(["Once"]);
  chat.save("user", "Once");
  await chat.write("Fine.");
  await chat.finish("Fine.");
  await expect(button(page, "Stop")).toHaveCount(0);
  // Two key presses before the page can react.
  await field(page).evaluate((element) => {
    for (let i = 0; i < 2; i++) {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    }
  });
  await expect(items(page)).toHaveCount(4);
  expect(await chat.sent()).toEqual(["Once", "Next"]);
});

test("Enter that picks a word in a Japanese or Chinese keyboard does not send", async ({ page }) => {
  const chat = await open(page);
  await field(page).fill("にほん");
  for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
    await field(page).evaluate((element, extra) => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...extra }));
    }, init);
  }
  await expect(field(page)).toHaveValue("にほん");
  expect(await chat.sent()).toEqual([]);
});

test("too long: says so and keeps the text", async ({ page }) => {
  const chat = await open(page);
  await field(page).fill("a".repeat(50_001));
  await expect(page.getByText("Use 50,000 characters or fewer. This message has 50,001.")).toBeVisible();
  await field(page).press("Enter");
  await expect(button(page, "Send")).toBeDisabled();
  expect(await chat.sent()).toEqual([]);
  await field(page).fill("a".repeat(50_000));
  await expect(button(page, "Send")).toBeEnabled();
});

test("a new session suggests what to ask", async ({ page }) => {
  const chat = await open(page);
  await expect(page.getByText("Talk to the interviewer")).toBeVisible();
  await button(page, "Ask me a hard question about this role.").click();
  await expect(field(page)).toHaveValue("Ask me a hard question about this role.");
  await expect(field(page)).toBeFocused();
  expect(await chat.sent()).toEqual([]);
});

test("screen readers hear the finished reply once, not every word", async ({ page }) => {
  const chat = await open(page);
  await chat.ask("Hi");
  await expect(spoken(page)).toHaveText("The interviewer is writing a reply.");
  await page.evaluate(() => {
    const region = document.querySelector("form")!.previousElementSibling!;
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(region.textContent!)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await chat.write("Use ", "**short** ", "answers.");
  await expect(items(page).last()).toContainText("Use short answers.");
  await expect(items(page).last().locator("[aria-live], [role=status], [role=log]")).toHaveCount(0);
  await chat.finish("Use **short** answers.");
  await expect(spoken(page)).toHaveText("Interviewer: Use short answers.");
  await expect(spoken(page)).toHaveText("", { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([
    "Interviewer: Use short answers.",
    "",
  ]);
});

test("leaving the tab in the middle of a reply leaves nothing stuck", async ({ page }) => {
  const chat = await open(page);
  await chat.ask("Explain locks");
  await chat.write("A lock keeps");
  await expect(items(page).last()).toContainText("A lock keeps");
  chat.save("assistant", "A lock keeps others");
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "History" })).toBeVisible();
  await expect(items(page)).toHaveCount(2);
  await page.getByRole("link", { name: "Chat" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Chat" })).toBeVisible();
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).last()).toContainText("A lock keeps others");
  await expect(button(page, "Stop")).toHaveCount(0);
  await chat.ask("Go on");
  await expect(items(page)).toHaveCount(4);
});

test("keyboard: Stop hands the focus on when the reply ends by itself", async ({ page }) => {
  const chat = await open(page);
  await chat.ask("Hi");
  await button(page, "Stop").focus();
  await chat.write("Hello.");
  await chat.finish("Hello.");
  await expect(field(page)).toBeFocused();
});

test("loading, then a failure with Try again", async ({ page, shot }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let up = false;
  await open(page, 2, async () => {
    await held;
    return up ? undefined : down;
  });
  await expect(page.getByRole("status").filter({ hasText: "Loading messages" })).toBeVisible();
  await shot("loading");
  release();
  await expect(page.getByRole("alert").filter({ hasText: "Could not load your messages." })).toBeVisible();
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await shot("load-failed");
  up = true;
  await button(page, "Try again").click();
  await expect(items(page)).toHaveCount(2);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone (${colorScheme}): tabs fit, long words and lines stay inside`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const chat = await open(page);
    const tabs = page.getByRole("navigation", { name: "Session" }).getByRole("link");
    await expect(tabs).toHaveCount(4);
    const boxes = await Promise.all((await tabs.all()).map(async (tab) => (await tab.boundingBox())!));
    expect(new Set(boxes.map(({ y }) => y)).size).toBe(1);
    expect(boxes[3].x + boxes[3].width).toBeLessThanOrEqual(375 - 16);
    await expect(page.getByText("Talk to the interviewer")).toBeVisible();
    await page.screenshot({ path: `test-results/chat-phone-empty-${colorScheme}.png` });

    await chat.ask("W".repeat(300));
    await chat.write(`${"I".repeat(300)}\n\n\`\`\`\n${"x".repeat(200)}\n\`\`\`\n\n`, "- one\n- two");
    await expect(items(page).last()).toContainText("two");
    await field(page).fill("line\n".repeat(30));
    expect(await overflow(page)).toBe(0);
    await expect.poll(() => fromEnd(page)).toBeLessThanOrEqual(1);
    expect((await field(page).boundingBox())!.height).toBeLessThanOrEqual(160);
    await page.screenshot({ path: `test-results/chat-phone-${colorScheme}.png` });
  });
}
