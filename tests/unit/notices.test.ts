import { describe, expect, it } from "vitest";

import { checkNoticeFile } from "@/features/notices/file";
import { lastDay, NOTICE_FILE_MAX_BYTES, usualStay } from "@/features/notices/options";

const starting = (head: number[], size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return bytes;
};
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const MP4 = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32];

describe("notice files", () => {
  it("accepts a PDF or a photo by its contents", () => {
    expect(checkNoticeFile(starting(PDF))).toEqual({
      ok: true,
      mime: "application/pdf",
      ext: "pdf",
    });
    expect(checkNoticeFile(starting(JPEG))).toMatchObject({ ok: true, ext: "jpg" });
  });

  it("refuses videos, web pages and anything else", () => {
    expect(checkNoticeFile(starting(MP4)).ok).toBe(false);
    expect(checkNoticeFile(new TextEncoder().encode("<script>alert(1)</script>")).ok).toBe(false);
    expect(checkNoticeFile(new Uint8Array()).ok).toBe(false);
  });

  it("refuses a file over 4 MB", () => {
    expect(checkNoticeFile(starting(PDF, NOTICE_FILE_MAX_BYTES)).ok).toBe(true);
    expect(checkNoticeFile(starting(PDF, NOTICE_FILE_MAX_BYTES + 1)).ok).toBe(false);
  });
});

describe("how long a notice stays", () => {
  it("counts from today, across a month, or stays until it is removed", () => {
    expect(lastDay("0", "2027-01-30")).toBe("2027-01-30");
    expect(lastDay("7", "2027-01-30")).toBe("2027-02-06");
    expect(lastDay("date", "2027-01-30", "2027-03-01")).toBe("2027-03-01");
    // A day left over from before is not used with another choice.
    expect(lastDay("always", "2027-01-30", "2027-03-01")).toBeNull();
  });
  it("suggests a week for news, and no end for a menu or rules", () => {
    expect(["notice", "event", "menu", "rules"].map(usualStay)).toEqual([
      "7",
      "7",
      "always",
      "always",
    ]);
  });
});
