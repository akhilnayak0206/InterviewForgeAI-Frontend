import type { Page } from "@playwright/test";
import type { Document } from "../src/lib/api/types";
import { ME, USER, expect, mockApi, test, type MockResponse } from "./fixtures";

// E3-2 (#47): read and delete a document.
const ID = "11111111-1111-4111-8111-111111111111";
const SESSION = {
  id: ID,
  user_id: USER.id,
  title: "Backend engineer at Acme",
  status: "active",
  summary: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
};
const SCANNED =
  "No text could be extracted from this PDF. It may be a scanned document (image-only). Please upload a PDF with selectable text.";
const TEXT = "Ada Example\nBackend engineer\n\n  - Python\n  - Postgres";
const LONG_TEXT = Array.from({ length: 3000 }, (_, i) => `Line ${i + 1}: made-up experience with queues and APIs.`).join("\n");

const doc = (n: number, overrides: Partial<Document> = {}): Document => ({
  id: `d${n}`,
  user_id: USER.id,
  session_id: ID,
  document_type: "resume",
  original_filename: `file-${n}.pdf`,
  mime_type: "application/pdf",
  file_size: 2048,
  status: "indexed",
  page_count: 1,
  error_message: null,
  created_at: "2026-03-04T12:00:00Z",
  updated_at: "2026-03-04T12:00:00Z",
  ...overrides,
});

type Answer = () => MockResponse | void | Promise<MockResponse | void>;

/**
 * Opens the page over a small backend that really deletes. An upload always adds file-9.pdf. `onRead` and
 * `onDelete` run first and may delay or fail the call. `deleted` lists the ids DELETE was called with; `remove`
 * deletes without the page knowing.
 */
async function open(
  page: Page,
  initial: Document[],
  { text = TEXT, onRead = () => {}, onDelete = () => {} }: { text?: string | null; onRead?: Answer; onDelete?: Answer } = {},
) {
  let all = initial;
  const uploaded = doc(9);
  const deleted: string[] = [];
  const remove = (id: string) => (all = all.filter((item) => item.id !== id));
  const gone: MockResponse = { status: 404, json: { detail: "BACKEND TEXT" } };
  await mockApi(page, {
    ...ME,
    [`GET /sessions/${ID}`]: { json: SESSION },
    "GET /sessions/": { json: { items: [SESSION], total: 1, page: 1, page_size: 20 } },
    "GET /jobs/": { json: { items: [], total: 0, page: 1, page_size: 100 } },
    "GET /documents/": () => ({ json: { items: all, total: all.length, page: 1, page_size: 100 } }),
    "POST /documents/upload": () => {
      if (all.includes(uploaded)) return { status: 409, json: { detail: "BACKEND TEXT" } };
      all = [uploaded, ...all];
      return { status: 201, json: uploaded };
    },
    ...Object.fromEntries(
      [...initial, uploaded].flatMap((item) => [
        [
          `GET /documents/${item.id}`,
          async () => (await onRead()) ?? (all.includes(item) ? { json: { ...item, extracted_text: text } } : gone),
        ],
        [
          `DELETE /documents/${item.id}`,
          async () => {
            deleted.push(item.id);
            const failure = await onDelete();
            if (failure) return failure;
            if (!all.includes(item)) return gone;
            remove(item.id);
            return { json: item };
          },
        ],
      ]),
    ),
  });
  await page.goto(`/sessions/${ID}/documents`);
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeVisible();
  await expect(rows(page)).toHaveCount(initial.length);
  return { deleted, remove };
}

const rows = (page: Page) => page.getByRole("list", { name: "Documents" }).getByRole("listitem");
const viewButton = (page: Page, name: string) => page.getByRole("button", { name: `View text of ${name}`, exact: true });
const deleteButton = (page: Page, name: string) => page.getByRole("button", { name: `Delete ${name}`, exact: true });
const confirmButton = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "Delete document" });
const textArea = (page: Page) => page.getByRole("dialog").getByRole("region", { name: "Text of the document" });
const toast = (page: Page, text: string) => page.getByRole("status").getByText(text);
/** Viewport only: a full-page picture moves fixed toasts and dialogs. */
const snap = (page: Page, step: string) =>
  page.screenshot({ path: `test-results/document-detail-${step}.png`, style: "nextjs-portal { display: none }" });

/** A promise and the function that resolves it, to hold a response back. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

test.beforeEach(({ signedIn }) => void signedIn);

for (const how of ["Close", "Esc", "a click outside"] as const) {
  test(`shows the text with its line breaks; ${how} goes back to where the user was`, async ({ page }) => {
    await open(page, Array.from({ length: 8 }, (_, i) => doc(8 - i)));
    await viewButton(page, "file-2.pdf").scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);
    await viewButton(page, "file-2.pdf").click();
    await expect(page.getByRole("dialog", { name: "file-2.pdf" })).toBeVisible();
    await expect(textArea(page)).toBeVisible();
    expect(await textArea(page).innerText()).toBe(TEXT);
    if (how === "Close") await page.getByRole("button", { name: "Close" }).click();
    else if (how === "Esc") await page.keyboard.press("Escape");
    else await page.mouse.click(5, 5);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(viewButton(page, "file-2.pdf")).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });
}

for (const [name, size] of [
  ["desktop", { width: 1280, height: 720 }],
  ["phone", { width: 375, height: 700 }],
] as const) {
  test(`a long document scrolls inside the dialog, also by keyboard (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, [doc(1)], { text: `${"W".repeat(5000)}\n${LONG_TEXT}` });
    await viewButton(page, "file-1.pdf").click();
    await expect(textArea(page)).toBeVisible();
    await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
    expect(await textArea(page).evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.keyboard.press("Tab");
    await expect(textArea(page)).toBeFocused();
    await page.keyboard.press("End");
    await expect.poll(() => textArea(page).evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
    await expect(page.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
    await snap(page, `long-${name}`);
  });
}

test("the text is shown as plain text, never as HTML", async ({ page }) => {
  const html = `<h1>Big</h1><img src=x onerror="window.hacked = true"><script>window.hacked = true</script> **bold** &amp;`;
  await open(page, [doc(1)], { text: html });
  await viewButton(page, "file-1.pdf").click();
  await expect(textArea(page)).toHaveText(html);
  expect(await textArea(page).evaluate((el) => el.childElementCount)).toBe(0);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

const unread: Array<[string, Partial<Document>, string]> = [
  ["scanned", { status: "failed", error_message: SCANNED }, SCANNED],
  [
    "damaged",
    { status: "failed", error_message: "Failed to open file '/app/uploads/x.pdf'" },
    "The file may be damaged. Check that it opens on your computer, save a new copy and add that.",
  ],
  ["no text and no reason", {}, "We found no text in this document."],
];
for (const [name, overrides, reason] of unread) {
  test(`a document that was not read (${name}) shows the reason instead of empty text`, async ({ page }) => {
    await open(page, [doc(1, overrides)], { text: null });
    await viewButton(page, "file-1.pdf").click();
    await expect(page.getByRole("dialog").getByText(reason)).toBeVisible();
    await expect(textArea(page)).toHaveCount(0);
    await expect(page.getByText("/app/")).toHaveCount(0);
  });
}

test("loading, then a failure with Try again", async ({ page }) => {
  let up = false;
  const { open: release, opened } = gate();
  await open(page, [doc(1)], {
    onRead: async () => {
      await opened;
      if (!up) return { status: 503, json: { detail: "BACKEND TEXT" } };
    },
  });
  await viewButton(page, "file-1.pdf").click();
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("Loading the text");
  await snap(page, "loading");
  release();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Could not load the text. Check your connection and try again.",
  );
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await snap(page, "load-failed");
  up = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(textArea(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
});

test("opening without a connection says so instead of loading forever", async ({ page, context }) => {
  await open(page, [doc(1)]);
  await page.route("**/api/v1/documents/d1", (route) => route.abort()); // stubs answer even when offline
  await context.setOffline(true);
  await viewButton(page, "file-1.pdf").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
});

test("opening a document that was deleted in another tab says so", async ({ page }) => {
  const { remove } = await open(page, [doc(1)]);
  remove("d1");
  await viewButton(page, "file-1.pdf").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("This document has been deleted.");
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("leaving the page with the text open: other pages work, and it is closed on return", async ({ page }) => {
  await open(page, [doc(1)]);
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goBack();
  await viewButton(page, "file-1.pdf").click();
  await expect(textArea(page)).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.getByRole("button", { name: "New session" }).click(); // fails if the hidden dialog still blocks the page
  await page.keyboard.press("Escape");
  await page.goBack();
  await expect(viewButton(page, "file-1.pdf")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await viewButton(page, "file-1.pdf").click();
  await expect(textArea(page)).toBeVisible();
});

test("delete asks first and names the file", async ({ page }) => {
  const { deleted } = await open(page, [doc(2), doc(1)]);
  await deleteButton(page, "file-1.pdf").click();
  const dialog = page.getByRole("dialog", { name: "Delete “file-1.pdf”?" });
  await expect(dialog).toHaveAccessibleDescription("It will be removed from this session. This cannot be undone.");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(deleted).toEqual([]);
});

for (const how of ["Cancel", "Esc"] as const) {
  test(`${how} changes nothing`, async ({ page }) => {
    const { deleted } = await open(page, [doc(2), doc(1)]);
    await deleteButton(page, "file-2.pdf").click();
    if (how === "Esc") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(deleteButton(page, "file-2.pdf")).toBeFocused();
    await expect(rows(page)).toHaveCount(2);
    expect(deleted).toEqual([]);
  });
}

test("keyboard only: confirming removes it, notifies, and the focus stays in the list", async ({ page }) => {
  const { deleted } = await open(page, [doc(2), doc(1)]);
  await deleteButton(page, "file-2.pdf").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab"); // Cancel has the focus first
  await page.keyboard.press("Enter");
  await expect(toast(page, "Document deleted")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(viewButton(page, "file-1.pdf")).toBeFocused();
  expect(deleted).toEqual(["d2"]);

  await deleteButton(page, "file-1.pdf").click();
  await confirmButton(page).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Documents" })).toBeFocused();
});

test("while deleting, a second press does nothing", async ({ page }) => {
  const { open: release, opened } = gate();
  const { deleted } = await open(page, [doc(2), doc(1)], { onDelete: () => opened });
  await deleteButton(page, "file-2.pdf").click();
  await confirmButton(page).click();
  await expect(deleteButton(page, "file-2.pdf")).toHaveAttribute("aria-disabled", "true");
  await expect(deleteButton(page, "file-2.pdf")).toHaveText("Deleting…");
  await expect(deleteButton(page, "file-2.pdf")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  release();
  await expect(rows(page)).toHaveCount(1);
  expect(deleted).toEqual(["d2"]);
});

test("a failed delete keeps the document, says why, and can be tried again", async ({ page }) => {
  let up = false;
  await open(page, [doc(1)], { onDelete: () => (up ? undefined : { status: 503, json: { detail: "BACKEND TEXT" } }) });
  await deleteButton(page, "file-1.pdf").click();
  await confirmButton(page).click();
  await expect(toast(page, "Could not delete the document. Something went wrong on the server.")).toBeVisible();
  await expect(page.getByText("BACKEND TEXT")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(deleteButton(page, "file-1.pdf")).toBeFocused();
  await snap(page, "delete-failed");
  up = true;
  await deleteButton(page, "file-1.pdf").click();
  await confirmButton(page).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
});

test("deleting without a connection fails right away", async ({ page, context }) => {
  await open(page, [doc(1)]);
  await page.route("**/api/v1/documents/d1", (route) => route.abort());
  await context.setOffline(true);
  await deleteButton(page, "file-1.pdf").click();
  await confirmButton(page).click();
  await expect(toast(page, "Could not delete the document. Check your connection and try again.")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test("an expired login goes to the login page without a second message", async ({ page }) => {
  await open(page, [doc(1)], { onDelete: () => ({ status: 401, json: { detail: "BACKEND TEXT" } }) });
  await deleteButton(page, "file-1.pdf").click();
  await confirmButton(page).click();
  await expect(page).toHaveURL(/\/login\?reason=expired$/);
  await expect(toast(page, "Could not delete")).toHaveCount(0);
});

test("already deleted in another tab: it just leaves the list", async ({ page }) => {
  const { remove } = await open(page, [doc(2), doc(1)]);
  remove("d2");
  await deleteButton(page, "file-2.pdf").click();
  await confirmButton(page).click();
  await expect(toast(page, "Document deleted")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(/could not|BACKEND TEXT/i)).toHaveCount(0);
});

test("the same file can be added again after deleting it", async ({ page }) => {
  await open(page, []);
  const added = page.getByText("file-9.pdf was added.");
  const add = async () => {
    await page.getByRole("radio", { name: "Resume" }).check();
    await page
      .getByLabel("Choose a file")
      .setInputFiles({ name: "file-9.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 made up") });
    await expect(rows(page)).toHaveCount(1);
    await expect(added).toBeVisible();
  };
  await add();
  await deleteButton(page, "file-9.pdf").click();
  await confirmButton(page).click();
  await expect(page.getByText("No documents yet")).toBeVisible();
  await expect(added).toHaveCount(0);
  await add();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`phone width with a very long and a blank file name (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 375, height: 700 });
    const long = `${"W".repeat(200)}.pdf`;
    await open(page, [doc(2, { original_filename: long }), doc(1, { original_filename: "  " })]);
    await viewButton(page, "Unnamed file").click();
    await expect(page.getByRole("dialog", { name: "Unnamed file" })).toBeVisible();
    await page.keyboard.press("Escape");
    await viewButton(page, long).click();
    await expect(textArea(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
    await snap(page, `phone-text-${colorScheme}`);
    await page.keyboard.press("Escape");
    await deleteButton(page, long).click();
    await expect(confirmButton(page)).toBeInViewport({ ratio: 1 });
    await snap(page, `phone-confirm-${colorScheme}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    const size = (await deleteButton(page, "Unnamed file").boundingBox())!;
    expect(size.height).toBeGreaterThanOrEqual(44);
  });
}
