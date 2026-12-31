import { describe, expect, it } from "vitest";
import { fileProblem, formatSize, mimeTypeOf } from "./document";

const MB = 1024 * 1024;
const file = (name: string, size = 1) => new File([new Uint8Array(size)], name);

describe("fileProblem", () => {
  it("accepts allowed types up to exactly 10 MB, whatever the case of the extension", () => {
    expect(fileProblem(file("cv.PDF", 10 * MB), "resume")).toBeNull();
    expect(fileProblem(file("job.pdf"), "job_description")).toBeNull();
    expect(fileProblem(file("job.txt"), "job_description")).toBeNull();
  });

  it("refuses other types, empty files and more than 10 MB", () => {
    expect(fileProblem(file("cv.txt"), "resume")).toMatch(/PDF/);
    expect(fileProblem(file("pdf"), "resume")).toMatch(/PDF/);
    expect(fileProblem(file("job.pdf.docx"), "job_description")).toMatch(/\.txt/);
    expect(fileProblem(file("cv.pdf", 0), "resume")).toMatch(/empty/);
    expect(fileProblem(file("cv.pdf", 10 * MB + 1), "resume")).toMatch(/10 MB/);
  });
});

it("mimeTypeOf goes by the file name", () => {
  expect(mimeTypeOf("a.pdf")).toBe("application/pdf");
  expect(mimeTypeOf("a.TXT")).toBe("text/plain");
  expect(mimeTypeOf("a.doc")).toBeNull();
});

it("formatSize", () => {
  expect([0, 1023, 1024, 1024 * 1024 - 1, 10 * MB].map(formatSize)).toEqual(["0 B", "1023 B", "1 KB", "1.0 MB", "10.0 MB"]);
});
