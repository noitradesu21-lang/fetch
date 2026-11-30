export interface ProbeStream {
  codec_type?: string | null;
  codec_name?: string | null;
  height?: number | null;
  width?: number | null;
  duration?: string | null;
}

export interface ProbeData {
  format?: {
    duration?: string | null;
    format_name?: string | null;
    size?: string | null;
  } | null;
  streams?: ProbeStream[] | null;
}

export interface ValidationInput {
  newFiles: string[];
  probe: ProbeData | null;
  expectedKind: "video" | "audio";
  maxHeight?: number | null;
  isLive?: boolean;
}

export interface ValidationResult {
  ok: boolean;
  reason?: string;
}

function parseDuration(probe: ProbeData): number | null {
  const raw = probe.format?.duration ?? probe.streams?.find((s) => s.duration)?.duration;
  if (!raw) return null;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

/**
 * Post-download gate. yt-dlp can exit 0 and leave two unmerged streams, so we
 * require exactly one new file, a readable probe, the expected stream layout,
 * and a positive duration for non-live media.
 */
export function validateOutput(input: ValidationInput): ValidationResult {
  const files = input.newFiles.filter((f) => f && !f.endsWith(".part"));
  if (files.length === 0) {
    return { ok: false, reason: "No output file was produced." };
  }
  if (files.length > 1) {
    return {
      ok: false,
      reason: `Expected one output file but found ${files.length}. Video and audio streams were probably not merged (check ffmpeg).`,
    };
  }
  if (!input.probe) {
    return { ok: false, reason: "ffprobe could not read the downloaded file." };
  }
  const streams = (input.probe.streams ?? []).filter(Boolean);
  if (streams.length === 0) {
    return { ok: false, reason: "The downloaded file contains no media streams." };
  }
  if (!input.probe.format?.format_name) {
    return { ok: false, reason: "The downloaded file has no recognizable container." };
  }

  const videoStreams = streams.filter((s) => s.codec_type === "video");
  const audioStreams = streams.filter((s) => s.codec_type === "audio");

  if (input.expectedKind === "video") {
    if (videoStreams.length === 0) {
      return { ok: false, reason: "The downloaded file has no video stream." };
    }
    if (typeof input.maxHeight === "number" && input.maxHeight > 0) {
      const tallest = Math.max(...videoStreams.map((s) => s.height ?? 0));
      if (tallest > input.maxHeight) {
        return {
          ok: false,
          reason: `Video is ${tallest}p but ${input.maxHeight}p was requested.`,
        };
      }
    }
  } else {
    if (audioStreams.length === 0) {
      return { ok: false, reason: "The downloaded file has no audio stream." };
    }
    if (videoStreams.length > 0) {
      return { ok: false, reason: "Audio-only output still contains a video stream." };
    }
  }

  if (!input.isLive) {
    const duration = parseDuration(input.probe);
    if (duration !== null && duration <= 0) {
      return { ok: false, reason: "The downloaded file has zero duration." };
    }
  }

  return { ok: true };
}

/** Parse ffprobe's `-of json` output; returns null when it is not usable JSON. */
export function parseProbeJson(text: string): ProbeData | null {
  try {
    const parsed = JSON.parse(text) as ProbeData;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}
