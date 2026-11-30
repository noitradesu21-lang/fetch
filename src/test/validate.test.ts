import { describe, expect, it } from "vitest";
import { parseProbeJson, validateOutput } from "../lib/validate";

const videoProbe = {
  format: { duration: "120.5", format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
  streams: [
    { codec_type: "video", codec_name: "h264", height: 1080, width: 1920 },
    { codec_type: "audio", codec_name: "aac" },
  ],
};

const audioProbe = {
  format: { duration: "120.5", format_name: "mp3" },
  streams: [{ codec_type: "audio", codec_name: "mp3" }],
};

describe("output validation", () => {
  it("accepts one valid merged video file", () => {
    expect(
      validateOutput({ newFiles: ["out.mp4"], probe: videoProbe, expectedKind: "video", maxHeight: 1080 }),
    ).toEqual({ ok: true });
  });

  it("rejects the silent unmerged case (two files)", () => {
    const result = validateOutput({
      newFiles: ["t.f394.mp4", "t.f251.webm"],
      probe: videoProbe,
      expectedKind: "video",
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("not merged");
  });

  it("rejects no output and unreadable probes", () => {
    expect(validateOutput({ newFiles: [], probe: videoProbe, expectedKind: "video" }).ok).toBe(false);
    expect(
      validateOutput({ newFiles: ["out.mp4"], probe: null, expectedKind: "video" }).reason,
    ).toContain("ffprobe");
  });

  it("rejects a video taller than the requested height", () => {
    const result = validateOutput({
      newFiles: ["out.mp4"],
      probe: videoProbe,
      expectedKind: "video",
      maxHeight: 720,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("1080p");
  });

  it("accepts audio-only output and rejects audio with a video stream", () => {
    expect(
      validateOutput({ newFiles: ["song.mp3"], probe: audioProbe, expectedKind: "audio" }),
    ).toEqual({ ok: true });
    const wrong = validateOutput({
      newFiles: ["song.mp3"],
      probe: videoProbe,
      expectedKind: "audio",
    });
    expect(wrong.ok).toBe(false);
  });

  it("ignores .part files when counting outputs", () => {
    expect(
      validateOutput({
        newFiles: ["out.mp4", "out.mp4.part"],
        probe: videoProbe,
        expectedKind: "video",
      }),
    ).toEqual({ ok: true });
  });

  it("parses ffprobe JSON and tolerates garbage", () => {
    expect(parseProbeJson(JSON.stringify(videoProbe))?.format?.duration).toBe("120.5");
    expect(parseProbeJson("not json")).toBeNull();
  });
});
