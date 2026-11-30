import { describe, expect, it } from "vitest";
import {
  checksumFor,
  checksumsMatch,
  isSha256,
  parseChecksums,
} from "../lib/checksum";

const HASH_A = "622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c";
const HASH_B = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

describe("SHA2-256SUMS parsing", () => {
  it("parses two-space and star separators", () => {
    const map = parseChecksums(`${HASH_A}  yt-dlp.exe\n${HASH_B} *yt-dlp_linux\n`);
    expect(map["yt-dlp.exe"]).toBe(HASH_A);
    expect(map["yt-dlp_linux"]).toBe(HASH_B);
  });

  it("ignores blanks, comments and malformed lines", () => {
    const map = parseChecksums(`\n# comment\nnot-a-hash  file\n${HASH_A}  ok.exe\n`);
    expect(Object.keys(map)).toEqual(["ok.exe"]);
  });

  it("finds a checksum by filename and by basename", () => {
    const text = `${HASH_A}  yt-dlp.exe\n`;
    expect(checksumFor(text, "yt-dlp.exe")).toBe(HASH_A);
    expect(checksumFor(text, "bin/yt-dlp.exe")).toBe(HASH_A);
    expect(checksumFor(text, "missing.exe")).toBeNull();
  });

  it("validates hash shape and compares case-insensitively", () => {
    expect(isSha256(HASH_A)).toBe(true);
    expect(isSha256("xyz")).toBe(false);
    expect(checksumsMatch(HASH_A, HASH_A.toUpperCase())).toBe(true);
    expect(checksumsMatch(HASH_A, HASH_B)).toBe(false);
    expect(checksumsMatch("bad", HASH_A)).toBe(false);
  });
});
