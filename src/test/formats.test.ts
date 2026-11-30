import { describe, expect, it } from "vitest";
import {
  buildAudioSelector,
  buildCatalog,
  buildVideoSelector,
  codecFamily,
  estimateSize,
  filterUsable,
} from "../lib/formats";
import type { RawFormat, VideoInfo } from "../types";

function fmt(partial: Partial<RawFormat>): RawFormat {
  return {
    format_id: "0",
    ext: "mp4",
    vcodec: "avc1.640028",
    acodec: "none",
    url: "https://example.com/v",
    height: 1080,
    tbr: 1000,
    ...partial,
  };
}

const info: VideoInfo = {
  id: "abc123",
  title: "Example",
  duration: 100,
  site: "YouTube",
  formats: [
    fmt({ format_id: "137", height: 1080, vcodec: "avc1.640028", filesize: 40_000_000 }),
    fmt({ format_id: "399", height: 1080, vcodec: "av01.0.08M.08", filesize_approx: 30_000_000, ext: "mp4" }),
    fmt({ format_id: "248", height: 1080, vcodec: "vp9", tbr: 800, ext: "webm" }),
    fmt({ format_id: "136", height: 720, vcodec: "avc1.4d401f", tbr: 500 }),
    fmt({ format_id: "140", height: null, vcodec: "none", acodec: "mp4a.40.2", abr: 128, ext: "m4a", filesize: 1_600_000 }),
    fmt({ format_id: "251", height: null, vcodec: "none", acodec: "opus", abr: 160, ext: "webm", filesize: 2_000_000 }),
    fmt({ format_id: "sb0", ext: "mhtml", vcodec: "none", acodec: "none", url: "https://example.com/sb" }),
    fmt({ format_id: "drm", has_drm: true }),
    fmt({ format_id: "nourl", url: null }),
  ],
};

describe("size fallback", () => {
  it("prefers exact filesize", () => {
    expect(estimateSize(fmt({ filesize: 1234, filesize_approx: 9999, tbr: 50 }), 100)).toEqual({
      bytes: 1234,
      approx: false,
    });
  });

  it("falls back to filesize_approx", () => {
    expect(estimateSize(fmt({ filesize: null, filesize_approx: 4321 }), 100)).toEqual({
      bytes: 4321,
      approx: true,
    });
  });

  it("estimates from duration and tbr with a tilde", () => {
    const result = estimateSize(fmt({ filesize: null, filesize_approx: null, tbr: 800 }), 10);
    expect(result.bytes).toBe(1_000_000);
    expect(result.approx).toBe(true);
  });

  it("returns unknown when nothing is available", () => {
    const result = estimateSize(fmt({ filesize: null, filesize_approx: null, tbr: null }), 10);
    expect(result).toEqual({ bytes: null, approx: true });
    expect(estimateSize(fmt({ tbr: 800 }), null).bytes).toBeNull();
  });
});

describe("format filtering and grouping", () => {
  it("drops storyboards, DRM and url-less formats", () => {
    const ids = filterUsable(info.formats).map((f) => f.format_id);
    expect(ids).not.toContain("sb0");
    expect(ids).not.toContain("drm");
    expect(ids).not.toContain("nourl");
  });

  it("groups by resolution and offers one choice per codec family", () => {
    const catalog = buildCatalog(info);
    expect(catalog.groups.map((g) => g.height)).toEqual([1080, 720]);
    expect(catalog.groups[0].choices.map((c) => c.codecFamily)).toEqual(["h264", "av1", "vp9"]);
    expect(catalog.groups[1].choices.map((c) => c.codecFamily)).toEqual(["h264"]);
    expect(catalog.maxHeight).toBe(1080);
  });

  it("marks AV1/VP9 as the smaller-file alternative when H.264 exists", () => {
    const catalog = buildCatalog(info);
    const [h264, av1] = catalog.groups[0].choices;
    expect(h264.smaller).toBe(false);
    expect(av1.smaller).toBe(true);
    expect(av1.label).toContain("smaller file");
  });

  it("never requires a raw selector to proceed", () => {
    const catalog = buildCatalog(info);
    for (const group of catalog.groups) {
      expect(group.choices.length).toBeGreaterThan(0);
      for (const choice of group.choices) expect(choice.label).toBeTruthy();
    }
  });

  it("adds video plus audio to the estimated size", () => {
    const catalog = buildCatalog(info);
    const h264 = catalog.groups[0].choices[0];
    expect(h264.sizeBytes).toBe(41_600_000);
  });
});

describe("container-aware audio pairing", () => {
  const audio251 = fmt({
    format_id: "251",
    height: null,
    vcodec: "none",
    acodec: "opus",
    ext: "webm",
    abr: 160,
    tbr: 160,
  });
  const audio140 = fmt({
    format_id: "140",
    height: null,
    vcodec: "none",
    acodec: "mp4a.40.2",
    ext: "m4a",
    abr: 128,
    tbr: 128,
  });

  it("builds a video-only catalog without audio or size data", () => {
    const videoOnly: VideoInfo = {
      id: "video-only",
      title: "Video only",
      duration: null,
      formats: [
        fmt({
          format_id: "v1",
          height: 720,
          vcodec: "avc1.4d401f",
          acodec: "none",
          filesize: null,
          filesize_approx: null,
          tbr: null,
        }),
      ],
    };
    const catalog = buildCatalog(videoOnly);
    expect(catalog.groups[0].choices[0].sizeBytes).toBeNull();
    expect(catalog.audio).toHaveLength(4);
  });

  it("pairs AV1-in-MP4 with M4A and keeps MP4", () => {
    const infoAv1: VideoInfo = {
      id: "av1",
      title: "AV1 MP4",
      duration: 600,
      formats: [
        fmt({
          format_id: "399",
          height: 1080,
          vcodec: "av01.0.08M.08",
          ext: "mp4",
        }),
        audio251,
        audio140,
      ],
    };
    const catalog = buildCatalog(infoAv1);
    const choice = catalog.groups[0].choices.find((c) => c.codecFamily === "av1")!;
    expect(choice.selector).toContain("ba[ext=m4a]");
    expect(choice.selector).not.toContain("ba[ext=webm]");
    expect(choice.container).toBe("mp4");
    expect(choice.mergeFormat).toBe("mp4");
  });

  it("pairs VP9-in-WebM with WebM audio and keeps WebM", () => {
    const infoVp9: VideoInfo = {
      id: "vp9",
      title: "VP9 WebM",
      duration: 600,
      formats: [
        fmt({ format_id: "248", height: 1080, vcodec: "vp9", ext: "webm" }),
        audio251,
        audio140,
      ],
    };
    const catalog = buildCatalog(infoVp9);
    const choice = catalog.groups[0].choices.find((c) => c.codecFamily === "vp9")!;
    expect(choice.selector).toContain("ba[ext=webm]");
    expect(choice.selector).not.toContain("ba[ext=m4a]");
    expect(choice.container).toBe("webm");
    expect(choice.mergeFormat).toBe("webm");
  });

  it("falls back to MKV when no audio track fits the video container", () => {
    const infoOpusOnly: VideoInfo = {
      id: "opus-only",
      title: "AV1 MP4 with Opus only",
      duration: 600,
      formats: [
        fmt({
          format_id: "399",
          height: 1080,
          vcodec: "av01.0.08M.08",
          ext: "mp4",
        }),
        audio251,
      ],
    };
    const catalog = buildCatalog(infoOpusOnly);
    const choice = catalog.groups[0].choices.find((c) => c.codecFamily === "av1")!;
    // MKV muxes any codec and is a legal --merge-output-format value; the old
    // behaviour asked for `webm`/`mp3` and yt-dlp rejected it before transfer.
    expect(choice.container).toBe("mkv");
    expect(choice.mergeFormat).toBe("mkv");
    expect(choice.selector).not.toContain("ba[ext=");
  });

  it("never adopts an audio-only container as the merge target", () => {
    const tiktok: VideoInfo = {
      id: "7712175748315925791",
      title: "TikTok",
      duration: 9,
      site: "TikTok",
      formats: [
        fmt({
          format_id: "h264_720p_963225-0",
          height: 1280,
          vcodec: "h264",
          acodec: "aac",
          ext: "mp4",
          filesize: 1_115_776,
        }),
        fmt({
          format_id: "bytevc1_720p_1082778-0",
          height: 1280,
          vcodec: "h265",
          acodec: "aac",
          ext: "mp4",
        }),
        fmt({
          format_id: "audio",
          height: null,
          vcodec: "none",
          acodec: "mp3",
          ext: "mp3",
          url: "https://example.com/a.mp3",
        }),
      ],
    };
    const catalog = buildCatalog(tiktok);
    const choice = catalog.groups[0].choices.find((c) => c.codecFamily === "h264")!;
    expect(["mp4", "webm", "mkv"]).toContain(choice.mergeFormat as string);
    expect(choice.mergeFormat).not.toBe("mp3");
    // Progressive format already carries audio, so nothing else is added to the size.
    expect(choice.sizeBytes).toBe(1_115_776);
  });

  it("uses MKV for a video-only H.264 stream whose only audio is MP3", () => {
    const videoOnlyMp3: VideoInfo = {
      id: "video-only-mp3",
      title: "DASH video, mp3 audio",
      duration: 30,
      formats: [
        fmt({ format_id: "v", height: 720, vcodec: "avc1.4d401f", acodec: "none" }),
        fmt({
          format_id: "audio",
          height: null,
          vcodec: "none",
          acodec: "mp3",
          ext: "mp3",
          tbr: 128,
        }),
      ],
    };
    const catalog = buildCatalog(videoOnlyMp3);
    const choice = catalog.groups[0].choices.find((c) => c.codecFamily === "h264")!;
    expect(choice.mergeFormat).toBe("mkv");
    expect(choice.container).toBe("mkv");
    expect(choice.label).toContain("MKV");
  });
});

describe("selector building", () => {
  it("uses the H.264-first chain for MP4 presets", () => {
    expect(buildVideoSelector(1080, "h264")).toBe(
      "bv*[height<=1080][vcodec~='^(avc1|h264)']+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]",
    );
  });

  it("matches the bare `h264` codec name some extractors report", () => {
    const selector = buildVideoSelector(1280, "h264");
    expect(selector).toContain("h264");
    expect(selector.startsWith("bv*[height<=1280]")).toBe(true);
  });

  it("builds AV1 and VP9 chains", () => {
    expect(buildVideoSelector(720, "av1")).toContain("[vcodec^=av01]");
    expect(buildVideoSelector(720, "vp9")).toContain("[vcodec^=vp9]");
  });

  it("carries the requested audio encoder into the job spec", () => {
    const catalog = buildCatalog(info);
    const best = catalog.audio.find((a) => a.key === "audio-best")!;
    const m4a = catalog.audio.find((a) => a.key === "audio-m4a")!;
    expect(best.audioFormat).toBe("best");
    expect(m4a.audioFormat).toBe("m4a");
    expect(m4a.label).toBe("M4A · AAC");
  });

  it("builds audio selectors per container", () => {
    expect(buildAudioSelector("m4a")).toBe("bestaudio[ext=m4a]/bestaudio/best");
    expect(buildAudioSelector("opus")).toBe("bestaudio[ext=webm]/bestaudio/best");
    expect(buildAudioSelector("best")).toBe("bestaudio/best");
  });

  it("maps codec strings to families", () => {
    expect(codecFamily("avc1.640028")).toBe("h264");
    expect(codecFamily("av01.0.08M.08")).toBe("av1");
    expect(codecFamily("vp9")).toBe("vp9");
    expect(codecFamily("none")).toBeNull();
  });
});
