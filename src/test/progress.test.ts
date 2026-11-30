import { describe, expect, it } from "vitest";
import { humanizeError, parseLine } from "../lib/progress";

describe("progress parsing", () => {
  it("parses the progress template", () => {
    const event = parseLine("PROG|1047552|1505504|NA|88288219.74|0| 69.6%");
    expect(event?.type).toBe("progress");
    if (event?.type !== "progress") return;
    expect(event.progress.percent).toBeCloseTo(69.57, 1);
    expect(event.progress.total).toBe(1505504);
    expect(event.progress.speed).toBeCloseTo(88288219.74);
    expect(event.progress.indeterminate).toBe(false);
  });

  it("marks unknown totals as indeterminate", () => {
    const event = parseLine("PROG|1000|NA|NA|NA|NA|NA");
    if (event?.type !== "progress") throw new Error("expected progress");
    expect(event.progress.indeterminate).toBe(true);
    expect(event.progress.percent).toBeNull();
  });

  it("stays indeterminate when only an estimate exists (fragmented DASH/HLS)", () => {
    const event = parseLine("PROG|500|NA|1000|NA|NA| 0.0%");
    if (event?.type !== "progress") throw new Error("expected progress");
    expect(event.progress.total).toBeNull();
    expect(event.progress.percent).toBeNull();
    expect(event.progress.indeterminate).toBe(true);
  });

  it("parses output paths and stages", () => {
    expect(parseLine("FILE|/tmp/a.mp4")).toEqual({ type: "file", path: "/tmp/a.mp4" });
    expect(parseLine("[Merger] Merging formats into \"a.mp4\"")).toEqual({
      type: "stage",
      stage: "merging",
    });
  });
});

describe("plain-language errors", () => {
  it("rewrites common engine failures", () => {
    expect(humanizeError("ERROR: Requested format is not available")).toContain("not available");
    expect(humanizeError("Sign in to confirm you're not a bot")).toContain("sign-in");
    expect(humanizeError("ERROR: Unsupported URL: https://x")).toContain("not supported");
    expect(humanizeError("ERROR: [generic] x is not a valid URL")).toContain("full URL");
  });

  it("falls back to the last ERROR line", () => {
    expect(humanizeError("noise\nERROR: something odd happened\nmore noise")).toBe(
      "something odd happened",
    );
  });
});
