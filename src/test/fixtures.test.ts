import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCatalog, buildVideoSelector } from "../lib/formats";
import type { VideoInfo } from "../types";

// Trimmed from a real `yt-dlp -J` response for
// https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd
// (engine 2026.11.24.232653). Only the fields the UI reads are kept.
const raw = readFileSync(
  new URL("./fixtures/dash-bbb.trimmed.json", import.meta.url),
  "utf8",
);
const info = JSON.parse(raw) as VideoInfo;

describe("real yt-dlp response", () => {
  it("groups a DASH manifest into one choice per resolution", () => {
    const catalog = buildCatalog(info);
    expect(catalog.groups.map((g) => g.height)).toEqual([
      2160, 1080, 720, 576, 432, 360, 270, 180,
    ]);
    for (const group of catalog.groups) {
      expect(group.choices).toHaveLength(1);
      expect(group.choices[0].codecFamily).toBe("h264");
    }
    expect(catalog.audio.map((a) => a.key)).toEqual([
      "audio-mp3",
      "audio-m4a",
      "audio-opus",
      "audio-best",
    ]);
  });

  it("keeps resolutions visible when no size is reported", () => {
    const catalog = buildCatalog(info);
    // This manifest has no duration and no filesize fields: R2 requires the
    // resolution to remain selectable and the size to read as unknown.
    const choice = catalog.groups.find((g) => g.height === 1080)!.choices[0];
    expect(choice.sizeBytes).toBeNull();
    expect(choice.label).toContain("1080p");
    expect(choice.label).toContain("MP4");
    expect(choice.label).toContain("H.264");
  });

  it("produces the documented 1080p MP4 selector", () => {
    const catalog = buildCatalog(info);
    const choice = catalog.groups.find((g) => g.height === 1080)!.choices[0];
    expect(choice.selector).toBe(buildVideoSelector(1080, "h264"));
    expect(choice.selector).toBe(
      "bv*[height<=1080][vcodec~='^(avc1|h264)']+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]",
    );
    expect(choice.mergeFormat).toBe("mp4");
  });
});
