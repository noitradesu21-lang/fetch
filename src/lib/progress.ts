import type { Progress } from "../types";

export type LineEvent =
  | { type: "progress"; progress: Progress }
  | { type: "file"; path: string }
  | { type: "stage"; stage: string }
  | null;

function num(value: string | undefined): number | null {
  if (!value) return null;
  const v = value.trim();
  if (v === "" || v === "NA" || v === "N/A" || v === "None") return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse one stdout line from yt-dlp run with
 * `--newline --progress-template "PROG|...|...|..."` plus
 * `--print "after_move:FILE|%(filepath)s"`.
 */
export function parseLine(line: string): LineEvent {
  const trimmed = line.trim();
  if (trimmed.startsWith("PROG|")) {
    const parts = trimmed.split("|");
    const downloaded = num(parts[1]);
    const total = num(parts[2]);
    const estimate = num(parts[3]);
    const speed = num(parts[4]);
    const eta = num(parts[5]);
    void estimate;
    void num(parts[6]);
    // Fragmented DASH/HLS downloads report a changing estimate and a
    // per-fragment byte count, so only an exact total drives a percentage.
    const exactTotal = total && total > 0 ? total : null;
    let percent: number | null = null;
    if (exactTotal && downloaded !== null) {
      percent = Math.min(100, Math.max(0, (downloaded / exactTotal) * 100));
    }
    return {
      type: "progress",
      progress: {
        percent,
        downloaded,
        total: exactTotal,
        speed,
        eta,
        indeterminate: exactTotal === null,
        stage: "downloading",
      },
    };
  }
  if (trimmed.startsWith("FILE|")) {
    return { type: "file", path: trimmed.slice(5).trim() };
  }
  if (trimmed.startsWith("[Merger]") || trimmed.includes("Merging formats")) {
    return { type: "stage", stage: "merging" };
  }
  if (trimmed.startsWith("[ExtractAudio]") || trimmed.includes("Extracting audio")) {
    return { type: "stage", stage: "extracting audio" };
  }
  if (trimmed.startsWith("[Metadata]") || trimmed.includes("Adding metadata")) {
    return { type: "stage", stage: "writing metadata" };
  }
  return null;
}

/** Convert a yt-dlp error line into a short, plain-language message. */
export function humanizeError(stderr: string, fallback = "Download failed."): string {
  const text = stderr.toLowerCase();
  if (text.includes("requested format is not available")) {
    return "That format is not available for this video. Pick another quality.";
  }
  if (text.includes("sign in to confirm") || text.includes("not a bot")) {
    return "The site asked for a sign-in check. Try again later or use browser cookies (advanced).";
  }
  if (text.includes("private video") || text.includes("login required")) {
    return "This video is private or needs an account.";
  }
  if (text.includes("video unavailable") || text.includes("not available in your country")) {
    return "This video is unavailable in your region.";
  }
  if (text.includes("ffmpeg is not installed") || text.includes("ffmpeg not found")) {
    return "ffmpeg is missing, so video and audio could not be merged.";
  }
  if (text.includes("not a valid url")) {
    return "That doesn't look like a web link. Paste a full URL starting with http:// or https://.";
  }
  if (text.includes("unsupported url")) {
    return "That link is not supported by the download engine.";
  }
  if (text.includes("timed out") || text.includes("connection")) {
    return "The connection dropped. Check your network and retry.";
  }
  const errorLine = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("ERROR:") || l.includes("ERROR:"))
    .pop();
  if (errorLine) return errorLine.replace(/^.*?ERROR:\s*/i, "").slice(0, 300);
  return fallback;
}
