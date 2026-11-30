import type {
  CodecFamily,
  FormatCatalog,
  FormatChoice,
  FormatGroup,
  RawFormat,
  VideoInfo,
} from "../types";

export interface SizeEstimate {
  bytes: number | null;
  approx: boolean;
}

export function codecFamily(vcodec?: string | null): CodecFamily | null {
  if (!vcodec || vcodec === "none") return null;
  const v = vcodec.toLowerCase();
  if (v.startsWith("avc1") || v.startsWith("h264")) return "h264";
  if (v.startsWith("av01") || v.startsWith("av1")) return "av1";
  if (v.startsWith("vp9") || v.startsWith("vp09")) return "vp9";
  return null;
}

export function codecName(family: CodecFamily | null): string {
  switch (family) {
    case "h264":
      return "H.264";
    case "av1":
      return "AV1";
    case "vp9":
      return "VP9";
    default:
      return "Unknown";
  }
}

export function normalizeContainer(ext?: string | null): string {
  const e = (ext ?? "").toLowerCase();
  if (e === "mp4" || e === "m4v" || e === "m4a") return "mp4";
  if (e === "webm") return "webm";
  if (e === "mkv") return "mkv";
  if (e === "mp3") return "mp3";
  if (e === "opus" || e === "ogg" || e === "oga") return "opus";
  return e || "file";
}

/** Drop storyboards, DRM entries, and anything without a downloadable URL. */
export function filterUsable(formats: RawFormat[]): RawFormat[] {
  return formats.filter((f) => {
    if (!f || !f.url) return false;
    if (f.has_drm === true) return false;
    const ext = (f.ext ?? "").toLowerCase();
    if (ext === "mhtml") return false;
    const v = f.vcodec ?? "none";
    const a = f.acodec ?? "none";
    if (v === "none" && a === "none") return false;
    return true;
  });
}

/**
 * Size fallback chain required by R2:
 * filesize -> filesize_approx -> duration * tbr * 1000 / 8 (approximate) -> unknown.
 */
export function estimateSize(f: RawFormat, duration?: number | null): SizeEstimate {
  if (typeof f.filesize === "number" && f.filesize > 0) {
    return { bytes: f.filesize, approx: false };
  }
  if (typeof f.filesize_approx === "number" && f.filesize_approx > 0) {
    return { bytes: f.filesize_approx, approx: true };
  }
  if (
    typeof f.tbr === "number" &&
    f.tbr > 0 &&
    typeof duration === "number" &&
    duration > 0
  ) {
    return { bytes: (duration * f.tbr * 1000) / 8, approx: true };
  }
  return { bytes: null, approx: true };
}

function combine(a: SizeEstimate, b: SizeEstimate | null): SizeEstimate {
  // A missing audio track (b === null) must never make this return null:
  // buildCatalog always reads size.bytes.
  if (!b || b.bytes === null) return a;
  if (a.bytes === null) return b;
  return { bytes: a.bytes + b.bytes, approx: a.approx || b.approx };
}

export type AudioContainer = "m4a" | "webm";

function audioExtForContainer(container: string): AudioContainer | null {
  if (container === "mp4") return "m4a";
  if (container === "webm") return "webm";
  return null;
}

function nativeAudioExt(f: RawFormat): AudioContainer | null {
  const ext = (f.ext ?? "").toLowerCase();
  if (ext === "m4a") return "m4a";
  if (ext === "webm") return "webm";
  return null;
}

export function heightLabel(height: number): string {
  if (height >= 4320) return `${height}p (8K)`;
  if (height >= 2160) return `${height}p (4K)`;
  if (height >= 1440) return `${height}p (2K)`;
  return `${height}p`;
}

function pickBestAudio(audios: RawFormat[], preferExt?: string): RawFormat | null {
  if (audios.length === 0) return null;
  const score = (f: RawFormat) => {
    let s = f.tbr ?? f.abr ?? 0;
    if (preferExt && (f.ext ?? "").toLowerCase() === preferExt) s += 1000;
    return s;
  };
  return [...audios].sort((a, b) => score(b) - score(a))[0];
}

export function buildVideoSelector(
  height: number,
  family: CodecFamily,
  audioExt: AudioContainer | null = family === "h264" ? "m4a" : null,
): string {
  const h = Math.max(1, Math.round(height));
  // TikTok and several other extractors report `h264`, not `avc1`, so match both.
  const codecFilter =
    family === "h264"
      ? "[vcodec~='^(avc1|h264)']"
      : family === "av1"
        ? "[vcodec^=av01]"
        : "[vcodec^=vp9]";
  // Prefer audio that can actually live in the chosen container; the bare
  // `ba` fallbacks still let yt-dlp degrade instead of failing.
  const audio = audioExt ? `ba[ext=${audioExt}]` : "ba";
  return `bv*[height<=${h}]${codecFilter}+${audio}/bv*[height<=${h}]+ba/b[height<=${h}]`;
}

export function buildAudioSelector(audioFormat: string): string {
  switch (audioFormat) {
    case "m4a":
      return "bestaudio[ext=m4a]/bestaudio/best";
    case "opus":
      return "bestaudio[ext=webm]/bestaudio/best";
    default:
      return "bestaudio/best";
  }
}

function videoBadge(f: RawFormat): string | undefined {
  const parts: string[] = [];
  const dr = (f.dynamic_range ?? "").toUpperCase();
  if (dr && dr !== "SDR") parts.push(dr === "DOLBY VISION" ? "Dolby Vision" : dr);
  if (typeof f.fps === "number" && f.fps >= 50) parts.push(`${Math.round(f.fps)} fps`);
  if (f.is_live) parts.push("Live");
  return parts.length ? parts.join(" · ") : undefined;
}

export function buildCatalog(info: VideoInfo): FormatCatalog {
  const usable = filterUsable(info.formats ?? []);
  const duration = info.duration ?? null;
  const videos = usable.filter(
    (f) => codecFamily(f.vcodec) !== null && typeof f.height === "number" && f.height > 0,
  );
  const audios = usable.filter(
    (f) =>
      (f.vcodec === "none" || !f.vcodec) &&
      f.acodec !== "none" &&
      !!f.acodec,
  );

  const heights = [...new Set(videos.map((f) => f.height as number))].sort((a, b) => b - a);
  const groups: FormatGroup[] = [];

  for (const height of heights) {
    const atHeight = videos.filter((f) => f.height === height);
    const byFamily = new Map<CodecFamily, RawFormat>();
    for (const f of atHeight) {
      const fam = codecFamily(f.vcodec)!;
      const current = byFamily.get(fam);
      if (!current || (f.tbr ?? 0) > (current.tbr ?? 0)) byFamily.set(fam, f);
    }
    const hasH264 = byFamily.has("h264");
    const choices: FormatChoice[] = [];
    for (const family of ["h264", "av1", "vp9"] as CodecFamily[]) {
      const f = byFamily.get(family);
      if (!f) continue;
      const progressive = !!f.acodec && f.acodec !== "none";
      let container =
        family === "h264"
          ? "mp4"
          : normalizeContainer(f.ext) === "mp4"
            ? "mp4"
            : normalizeContainer(f.ext) === "webm"
              ? "webm"
              : "mp4";
      const preferredAudioExt = audioExtForContainer(container);
      const matchingAudios = preferredAudioExt
        ? audios.filter((a) => nativeAudioExt(a) === preferredAudioExt)
        : [];
      let audioFmt: RawFormat | null = null;
      let audioExt: AudioContainer | null = null;
      if (progressive) {
        // Already carries its own audio track: nothing to match, nothing to merge.
        audioFmt = null;
        audioExt = null;
      } else if (matchingAudios.length > 0) {
        audioFmt = pickBestAudio(matchingAudios);
        audioExt = preferredAudioExt;
      } else {
        // The only audio the site offers cannot live in this video container
        // (TikTok ships mp3, so `--merge-output-format mp3` is rejected before
        // any transfer). MKV muxes any codec and is a legal merge target.
        audioFmt = pickBestAudio(audios);
        if (audioFmt) container = "mkv";
        audioExt = null;
      }
      const size = combine(
        estimateSize(f, duration),
        audioFmt ? estimateSize(audioFmt, duration) : null,
      );
      const mergeFormat = container;
      const badge = videoBadge(f);
      const smaller = family !== "h264" && hasH264;
      const parts = [heightLabel(height), container.toUpperCase(), codecName(family)];
      if (badge) parts.push(badge);
      if (smaller) parts.push("smaller file");
      choices.push({
        key: `v${height}-${family}`,
        kind: "video",
        height,
        container,
        codec: codecName(family),
        codecFamily: family,
        sizeBytes: size.bytes,
        sizeApprox: size.approx,
        formatId: f.format_id,
        label: parts.join(" · "),
        selector: buildVideoSelector(height, family, audioExt),
        mergeFormat,
        badge,
        smaller,
      });
    }
    groups.push({ height, label: heightLabel(height), choices });
  }

  const audioPresets: Array<{
    key: string;
    format: string;
    codec: string;
    prefer?: string;
  }> = [
    { key: "audio-mp3", format: "mp3", codec: "MP3" },
    { key: "audio-m4a", format: "m4a", codec: "AAC", prefer: "m4a" },
    { key: "audio-opus", format: "opus", codec: "Opus", prefer: "webm" },
    { key: "audio-best", format: "best", codec: "Best available" },
  ];

  const audio: FormatChoice[] = audioPresets.map((preset) => {
    let size: SizeEstimate = { bytes: null, approx: true };
    if (preset.format === "best") {
      const best = audios
        .map((f) => estimateSize(f, duration))
        .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0))[0];
      if (best) size = best;
    } else {
      const f = pickBestAudio(audios, preset.prefer);
      if (f) size = estimateSize(f, duration);
    }
    const container = preset.format === "best" ? "audio" : preset.format;
    const label =
      preset.format === "best"
        ? "Best available"
        : preset.format === "m4a"
          ? "M4A · AAC"
          : preset.format === "opus"
            ? "Opus"
            : "MP3";
    return {
      key: preset.key,
      kind: "audio",
      container,
      codec: preset.codec,
      sizeBytes: size.bytes,
      sizeApprox: size.approx,
      audioFormat: preset.format,
      label,
      selector: buildAudioSelector(preset.format),
      mergeFormat: null,
    };
  });

  return {
    groups,
    audio,
    maxHeight: heights.length ? heights[0] : null,
  };
}

export function advancedFormats(formats: RawFormat[]): RawFormat[] {
  return [...filterUsable(formats)].sort((a, b) => {
    const h = (b.height ?? 0) - (a.height ?? 0);
    if (h !== 0) return h;
    return (b.tbr ?? 0) - (a.tbr ?? 0);
  });
}

export function describeRawFormat(f: RawFormat): string {
  const kind = codecFamily(f.vcodec) ? "video" : "audio";
  const res = f.height ? `${f.height}p` : f.resolution ?? "audio";
  return `${f.format_id} · ${kind} · ${res} · ${(f.ext ?? "?").toUpperCase()} · ${f.vcodec ?? "-"}/${f.acodec ?? "-"}`;
}
