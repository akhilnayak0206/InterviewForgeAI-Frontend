import { createApiClient } from "../../src/lib/api/client";
import { createSession } from "../../src/lib/api/sessions";
import { API_URL, expect, test } from "./fixtures";

// E3-1 (#46) against the REAL backend, one screenshot per step. All documents are made up here.

/** A tiny one-page PDF. `content` draws the page; `trailer` adds trailer entries. */
function pdf(content: string, trailer = ""): string {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return String(offset).padStart(10, "0");
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join("")}`;
  return `${out}trailer\n<</Size 6/Root 1 0 R${trailer}>>\nstartxref\n${xref}\n%%EOF`;
}
const textPdf = (text: string) => pdf(`BT /F1 12 Tf 20 200 Td (${text}) Tj ET`);
const file = (name: string, content: string, mimeType = "application/pdf") => ({
  name,
  mimeType,
  buffer: Buffer.from(content),
});

test("add documents: empty, resume, job description, scanned, damaged, password, duplicate, wrong type, phone", async ({
  page,
  liveUser,
  shot,
}) => {
  const client = createApiClient({ baseUrl: API_URL, getToken: () => liveUser.token });
  const session = await createSession(client, { title: "Backend engineer at Acme" });
  const rows = page.getByRole("list", { name: "Documents" }).getByRole("listitem");
  const alert = page.getByRole("main").getByRole("alert");
  const input = page.getByLabel("Choose a file");
  const choose = (type: "Resume" | "Job description") => page.getByRole("radio", { name: type }).check();

  await page.goto(`/sessions/${session.id}`);
  await expect(page).toHaveURL(`/sessions/${session.id}/documents`);
  await expect(page.getByText("No documents yet")).toBeVisible();
  await shot("1-empty");

  const resume = file("sample-resume.pdf", textPdf("Made-up resume: backend engineer"));
  await choose("Resume");
  await shot("2-type-chosen");
  await input.setInputFiles(resume);
  await expect(rows).toHaveText([/^sample-resume\.pdfReadResume · \d+ B$/]);
  await expect(page.getByText("sample-resume.pdf was added.")).toBeVisible();
  await shot("3-resume-added");

  await choose("Job description");
  await input.setInputFiles(file("sample-job.txt", "Made-up job: build APIs in Python.", "text/plain;charset=utf-8"));
  await expect(rows.first()).toHaveText(/^sample-job\.txtReadJob description · \d+ B$/);
  await shot("4-job-description-added");

  await choose("Resume");
  await input.setInputFiles(file("scanned.pdf", pdf("0 0 100 100 re f")));
  await expect(rows.first()).toContainText("Couldn't read");
  await expect(rows.first()).toContainText("Please upload a PDF with selectable text.");
  await shot("5-scanned-pdf");

  await choose("Resume");
  await input.setInputFiles(file("damaged.pdf", "%PDF-1.4\nnothing useful"));
  await expect(rows.first()).toContainText("The file may be damaged.");
  await expect(page.getByText(/uploads|\/app/)).toHaveCount(0);
  await shot("6-damaged-pdf");

  await choose("Job description");
  await input.setInputFiles(resume);
  await expect(alert).toContainText("You already added this file to this session as a resume.");
  await expect(rows).toHaveCount(4);
  await shot("7-already-added");

  await choose("Resume");
  await input.setInputFiles(file("resume.docx", "made up", "application/octet-stream"));
  await expect(alert).toHaveText("A resume must be a PDF file.");
  await shot("8-wrong-type");

  await input.setInputFiles(file("not-really.pdf", "just text"));
  await expect(alert).toContainText("This doesn't look like a valid file.");
  await expect(rows).toHaveCount(4);
  await shot("9-not-a-real-pdf");

  // The backend crashes on these today (see "Backend gaps"): an error, and the file stays listed as unread.
  const hex = (byte: string, count: number) => `<${byte.repeat(count)}>`;
  const encrypt = `/ID[${hex("01", 16)}${hex("01", 16)}]/Encrypt<</Filter/Standard/V 1/R 2/P -44/O${hex("ab", 32)}/U${hex("cd", 32)}>>`;
  await input.setInputFiles(file("with-password.pdf", pdf("BT ET", encrypt)));
  await expect(alert).toContainText("this file may not have been added");
  await expect(rows.first()).toContainText("the file may be password-protected");
  await shot("10-password-protected");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toContainText("You already added this file, but it couldn't be read.");
  await shot("11-password-protected-again");

  await page.reload();
  await expect(rows).toHaveCount(5);
  await page.setViewportSize({ width: 375, height: 700 });
  await shot("12-phone-after-refresh");
});
