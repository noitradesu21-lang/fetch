import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  EngineStatus,
  PortableStatus,
  Job,
  Settings,
  ToolStatus,
  VideoInfo,
} from "../types";

export const isTauri =
  typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

export interface JobSpec {
  url: string;
  title: string;
  thumbnail?: string | null;
  kind: "video" | "audio";
  presetLabel: string;
  selector: string;
  audioFormat?: string | null;
  mergeFormat?: string | null;
  maxHeight?: number | null;
}

export type JobListener = (job: Job) => void;
export type QueueListener = (jobs: Job[]) => void;

/* ------------------------------------------------------------------ */
/* Tauri bridge                                                        */
/* ------------------------------------------------------------------ */

export async function getSettings(): Promise<Settings> {
  return invoke<Settings>("get_settings");
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  return invoke<Settings>("save_settings", { settings });
}

export async function fetchFormats(url: string): Promise<VideoInfo> {
  return invoke<VideoInfo>("fetch_formats", { url });
}

export async function probeBinaries(): Promise<ToolStatus[]> {
  return invoke<ToolStatus[]>("probe_binaries");
}

export async function engineStatus(): Promise<EngineStatus> {
  return invoke<EngineStatus>("engine_status");
}

export async function checkEngineUpdate(): Promise<EngineStatus> {
  return invoke<EngineStatus>("check_engine_update");
}

export async function applyEngineUpdate(): Promise<EngineStatus> {
  return invoke<EngineStatus>("apply_engine_update");
}

export async function portableStatus(): Promise<PortableStatus> {
  return invoke<PortableStatus>("portable_status");
}

export async function checkPortableUpdate(): Promise<PortableStatus> {
  return invoke<PortableStatus>("check_portable_update");
}

export async function applyPortableUpdate(): Promise<PortableStatus> {
  return invoke<PortableStatus>("apply_portable_update");
}

export async function listJobs(): Promise<Job[]> {
  return invoke<Job[]>("list_jobs");
}

export async function enqueueJob(spec: JobSpec): Promise<Job> {
  return invoke<Job>("enqueue_job", { spec });
}

export async function pauseJob(id: string): Promise<void> {
  return invoke("pause_job", { id });
}

export async function resumeJob(id: string): Promise<void> {
  return invoke("resume_job", { id });
}

export async function cancelJob(id: string): Promise<void> {
  return invoke("cancel_job", { id });
}

export async function retryJob(id: string): Promise<void> {
  return invoke("retry_job", { id });
}

export async function clearFinished(): Promise<void> {
  return invoke("clear_finished");
}

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  if (!isTauri) return defaultPath ?? null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    directory: true,
    multiple: false,
    defaultPath,
    title: "Choose where downloads are saved",
  });
  return typeof selected === "string" ? selected : null;
}

export async function subscribeJobs(
  onJob: JobListener,
  onQueue: QueueListener,
): Promise<() => void> {
  if (!isTauri) return mockSubscribe(onJob, onQueue);
  const unlistenJob: UnlistenFn = await listen<Job>("job:update", (event) =>
    onJob(event.payload),
  );
  const unlistenQueue: UnlistenFn = await listen<Job[]>("queue:update", (event) =>
    onQueue(event.payload),
  );
  return () => {
    unlistenJob();
    unlistenQueue();
  };
}

/* ------------------------------------------------------------------ */
/* Browser preview mock (used by `npm run dev` without Tauri)           */
/* ------------------------------------------------------------------ */

const MOCK_SETTINGS: Settings = {
  downloadDir: "~/Videos",
  filenameTemplate: "%(title)s [%(id)s].%(ext)s",
  audioFormat: "mp3",
  maxConcurrent: 2,
  engineChannel: "nightly",
  useJsRuntime: true,
  keepPartialOnCancel: false,
};

const mockJobs: Job[] = [];
const mockJobListeners = new Set<JobListener>();
const mockQueueListeners = new Set<QueueListener>();
const mockTimers = new Map<string, number>();

function emitMock(job: Job) {
  const index = mockJobs.findIndex((j) => j.id === job.id);
  if (index >= 0) mockJobs[index] = job;
  else mockJobs.unshift(job);
  for (const listener of mockJobListeners) listener(job);
  for (const listener of mockQueueListeners) listener([...mockJobs]);
}

function mockSubscribe(onJob: JobListener, onQueue: QueueListener) {
  mockJobListeners.add(onJob);
  mockQueueListeners.add(onQueue);
  onQueue([...mockJobs]);
  return () => {
    mockJobListeners.delete(onJob);
    mockQueueListeners.delete(onQueue);
  };
}

function mockAdvance(id: string) {
  const timer = window.setInterval(() => {
    const job = mockJobs.find((j) => j.id === id);
    if (!job) {
      window.clearInterval(timer);
      return;
    }
    if (job.status === "paused" || job.status === "canceled") {
      window.clearInterval(timer);
      return;
    }
    const p = job.progress ?? {
      percent: 0,
      downloaded: 0,
      total: 40_000_000,
      speed: 6_200_000,
      eta: 7,
      indeterminate: false,
      stage: "downloading",
    };
    const percent = Math.min(100, (p.percent ?? 0) + 7 + Math.random() * 9);
    if (percent >= 92 && job.status === "downloading") {
      emitMock({
        ...job,
        status: "merging",
        progress: { ...p, percent: 96, stage: "merging" },
      });
      return;
    }
    if (percent >= 100) {
      window.clearInterval(timer);
      mockTimers.delete(id);
      emitMock({
        ...job,
        status: "done",
        outputPath: `~/Videos/${job.title}.mp4`,
        progress: { ...p, percent: 100, eta: 0, stage: "done" },
      });
      return;
    }
    emitMock({
      ...job,
      status: "downloading",
      progress: {
        ...p,
        percent,
        downloaded: Math.round(((p.total ?? 0) * percent) / 100),
        eta: Math.max(1, Math.round(((100 - percent) / 100) * 40)),
        stage: "downloading",
      },
    });
  }, 700);
  mockTimers.set(id, timer);
}

const MOCK_INFO: VideoInfo = {
  id: "dQw4w9WgXcQ",
  title: "Big Buck Bunny — Blender Open Movie",
  duration: 596,
  thumbnail:
    "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Big_buck_bunny_poster_big.jpg/320px-Big_buck_bunny_poster_big.jpg",
  site: "YouTube",
  webpage_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  formats: [
    { format_id: "313", ext: "webm", vcodec: "vp9", acodec: "none", height: 2160, tbr: 18000, url: "x" },
    { format_id: "308", ext: "webm", vcodec: "vp9", acodec: "none", height: 1440, tbr: 9000, url: "x" },
    { format_id: "137", ext: "mp4", vcodec: "avc1.640028", acodec: "none", height: 1080, tbr: 4300, url: "x", filesize: 320_000_000 },
    { format_id: "399", ext: "mp4", vcodec: "av01.0.08M.08", acodec: "none", height: 1080, tbr: 2800, url: "x", filesize_approx: 210_000_000 },
    { format_id: "248", ext: "webm", vcodec: "vp9", acodec: "none", height: 1080, tbr: 2600, url: "x" },
    { format_id: "136", ext: "mp4", vcodec: "avc1.4d401f", acodec: "none", height: 720, tbr: 1600, url: "x", filesize: 120_000_000 },
    { format_id: "247", ext: "webm", vcodec: "vp9", acodec: "none", height: 720, tbr: 1100, url: "x" },
    { format_id: "135", ext: "mp4", vcodec: "avc1.4d401e", acodec: "none", height: 480, tbr: 900, url: "x" },
    { format_id: "134", ext: "mp4", vcodec: "avc1.4d401e", acodec: "none", height: 360, tbr: 600, url: "x" },
    { format_id: "140", ext: "m4a", vcodec: "none", acodec: "mp4a.40.2", abr: 128, url: "x", filesize: 9_500_000 },
    { format_id: "251", ext: "webm", vcodec: "none", acodec: "opus", abr: 160, url: "x", filesize: 12_000_000 },
    { format_id: "sb0", ext: "mhtml", vcodec: "none", acodec: "none", url: "x" },
  ],
};

export async function mockFetchFormats(url: string): Promise<VideoInfo> {
  await new Promise((r) => setTimeout(r, 900));
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("Enter a full link starting with http:// or https://");
  }
  return { ...MOCK_INFO, webpage_url: url };
}

export const mockApi = {
  getSettings: async () => ({ ...MOCK_SETTINGS }),
  saveSettings: async (settings: Settings) => ({ ...settings }),
  probeBinaries: async (): Promise<ToolStatus[]> => [
    { name: "yt-dlp", path: "bin/yt-dlp", version: "2026.11.24.232653", ok: true },
    { name: "ffmpeg", path: "/usr/bin/ffmpeg", version: "7.1.1", ok: true },
    { name: "ffprobe", path: "/usr/bin/ffprobe", version: "7.1.1", ok: true },
    { name: "deno", path: null, version: null, ok: false, error: "Not found" },
  ],
  engineStatus: async (): Promise<EngineStatus> => ({
    version: "2026.11.24.232653",
    path: "bin/yt-dlp",
    channel: "nightly",
    latestTag: "2026.11.24.232653",
    updateAvailable: false,
  }),
  portableStatus: async (): Promise<PortableStatus> => ({
    portable: false,
    version: "0.3.11",
    latestVersion: null,
    updateAvailable: false,
  }),
  checkPortableUpdate: async (): Promise<PortableStatus> => ({
    portable: false,
    version: "0.3.11",
    latestVersion: null,
    updateAvailable: false,
  }),
  applyPortableUpdate: async (): Promise<PortableStatus> => ({
    portable: false,
    version: "0.3.11",
    latestVersion: null,
    updateAvailable: false,
  }),
  checkEngineUpdate: async (): Promise<EngineStatus> => ({
    version: "2026.11.24.232653",
    path: "bin/yt-dlp",
    channel: "nightly",
    latestTag: "2026.11.24.232653",
    updateAvailable: false,
  }),
  applyEngineUpdate: async (): Promise<EngineStatus> => ({
    version: "2026.11.24.232653",
    path: "bin/yt-dlp",
    channel: "nightly",
    updateAvailable: false,
  }),
  listJobs: async () => [...mockJobs],
  enqueueJob: async (spec: JobSpec): Promise<Job> => {
    const job: Job = {
      id: `mock-${Date.now()}`,
      url: spec.url,
      title: spec.title,
      thumbnail: spec.thumbnail,
      kind: spec.kind,
      presetLabel: spec.presetLabel,
      selector: spec.selector,
      audioFormat: spec.audioFormat,
      mergeFormat: spec.mergeFormat,
      maxHeight: spec.maxHeight,
      status: "queued",
      progress: null,
      error: null,
      outputPath: null,
      workDir: "~/Fetch/work/mock",
      createdAt: Date.now(),
      attempt: 1,
    };
    emitMock(job);
    mockAdvance(job.id);
    return job;
  },
  pauseJob: async (id: string) => {
    const job = mockJobs.find((j) => j.id === id);
    if (job) emitMock({ ...job, status: "paused" });
  },
  resumeJob: async (id: string) => {
    const job = mockJobs.find((j) => j.id === id);
    if (job) {
      emitMock({ ...job, status: "downloading" });
      mockAdvance(id);
    }
  },
  cancelJob: async (id: string) => {
    const job = mockJobs.find((j) => j.id === id);
    const timer = mockTimers.get(id);
    if (timer) window.clearInterval(timer);
    if (job) emitMock({ ...job, status: "canceled", progress: null });
  },
  retryJob: async (id: string) => {
    const job = mockJobs.find((j) => j.id === id);
    if (job) {
      emitMock({ ...job, status: "queued", error: null, attempt: job.attempt + 1 });
      mockAdvance(id);
    }
  },
  clearFinished: async () => {
    for (let i = mockJobs.length - 1; i >= 0; i -= 1) {
      if (["done", "error", "canceled"].includes(mockJobs[i].status)) mockJobs.splice(i, 1);
    }
    for (const listener of mockQueueListeners) listener([...mockJobs]);
  },
};
