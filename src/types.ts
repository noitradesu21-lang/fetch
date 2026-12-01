export interface RawFormat {
  format_id: string;
  ext?: string | null;
  vcodec?: string | null;
  acodec?: string | null;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  tbr?: number | null;
  abr?: number | null;
  filesize?: number | null;
  filesize_approx?: number | null;
  has_drm?: boolean | null;
  url?: string | null;
  dynamic_range?: string | null;
  protocol?: string | null;
  format_note?: string | null;
  resolution?: string | null;
  language?: string | null;
  is_live?: boolean | null;
}

export interface VideoInfo {
  id: string;
  title: string;
  duration?: number | null;
  thumbnail?: string | null;
  site?: string | null;
  webpage_url?: string | null;
  is_live?: boolean | null;
  formats: RawFormat[];
}

export type CodecFamily = "h264" | "av1" | "vp9";

export interface FormatChoice {
  key: string;
  kind: "video" | "audio";
  height?: number;
  container: string;
  codec: string;
  codecFamily?: CodecFamily;
  sizeBytes: number | null;
  sizeApprox: boolean;
  formatId?: string;
  audioFormat?: string;
  label: string;
  selector: string;
  mergeFormat?: string | null;
  badge?: string;
  smaller?: boolean;
}

export interface FormatGroup {
  height: number;
  label: string;
  choices: FormatChoice[];
}

export interface FormatCatalog {
  groups: FormatGroup[];
  audio: FormatChoice[];
  maxHeight: number | null;
}

export interface Progress {
  percent: number | null;
  downloaded: number | null;
  total: number | null;
  speed: number | null;
  eta: number | null;
  indeterminate: boolean;
  stage: string;
}

export type JobStatus =
  | "queued"
  | "downloading"
  | "merging"
  | "paused"
  | "done"
  | "error"
  | "canceled";

export interface Job {
  id: string;
  url: string;
  title: string;
  thumbnail?: string | null;
  kind: "video" | "audio";
  presetLabel: string;
  selector: string;
  audioFormat?: string | null;
  mergeFormat?: string | null;
  maxHeight?: number | null;
  status: JobStatus;
  progress?: Progress | null;
  error?: string | null;
  outputPath?: string | null;
  workDir: string;
  createdAt: number;
  attempt: number;
}

export interface Settings {
  downloadDir: string;
  filenameTemplate: string;
  audioFormat: string;
  maxConcurrent: number;
  engineChannel: string;
  useJsRuntime: boolean;
  keepPartialOnCancel: boolean;
}

export interface ToolStatus {
  name: string;
  path: string | null;
  version: string | null;
  ok: boolean;
  error?: string | null;
}

export interface PortableStatus {
  portable: boolean;
  version: string;
  latestVersion?: string | null;
  updateAvailable?: boolean;
  error?: string | null;
}

export interface EngineStatus {
  version: string | null;
  path: string | null;
  channel: string;
  latestTag?: string | null;
  updateAvailable?: boolean;
  error?: string | null;
}
