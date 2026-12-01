import * as bridge from "./bridge";
import type { EngineStatus, Job, PortableStatus, Settings, ToolStatus, VideoInfo } from "../types";

export const isTauri = bridge.isTauri;
export type { JobSpec } from "./bridge";

export async function getSettings(): Promise<Settings> {
  return isTauri ? bridge.getSettings() : bridge.mockApi.getSettings();
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  return isTauri ? bridge.saveSettings(settings) : bridge.mockApi.saveSettings(settings);
}

export async function fetchFormats(url: string): Promise<VideoInfo> {
  return isTauri ? bridge.fetchFormats(url) : bridge.mockFetchFormats(url);
}

export async function probeBinaries(): Promise<ToolStatus[]> {
  return isTauri ? bridge.probeBinaries() : bridge.mockApi.probeBinaries();
}

export async function engineStatus(): Promise<EngineStatus> {
  return isTauri ? bridge.engineStatus() : bridge.mockApi.engineStatus();
}

export async function checkEngineUpdate(): Promise<EngineStatus> {
  return isTauri ? bridge.checkEngineUpdate() : bridge.mockApi.checkEngineUpdate();
}

export async function applyEngineUpdate(): Promise<EngineStatus> {
  return isTauri ? bridge.applyEngineUpdate() : bridge.mockApi.applyEngineUpdate();
}

export async function portableStatus(): Promise<PortableStatus> {
  return isTauri ? bridge.portableStatus() : bridge.mockApi.portableStatus();
}

export async function checkPortableUpdate(): Promise<PortableStatus> {
  return isTauri ? bridge.checkPortableUpdate() : bridge.mockApi.checkPortableUpdate();
}

export async function applyPortableUpdate(): Promise<PortableStatus> {
  return isTauri ? bridge.applyPortableUpdate() : bridge.mockApi.applyPortableUpdate();
}

export async function listJobs(): Promise<Job[]> {
  return isTauri ? bridge.listJobs() : bridge.mockApi.listJobs();
}

export async function enqueueJob(spec: bridge.JobSpec): Promise<Job> {
  return isTauri ? bridge.enqueueJob(spec) : bridge.mockApi.enqueueJob(spec);
}

export async function pauseJob(id: string): Promise<void> {
  return isTauri ? bridge.pauseJob(id) : bridge.mockApi.pauseJob(id);
}

export async function resumeJob(id: string): Promise<void> {
  return isTauri ? bridge.resumeJob(id) : bridge.mockApi.resumeJob(id);
}

export async function cancelJob(id: string): Promise<void> {
  return isTauri ? bridge.cancelJob(id) : bridge.mockApi.cancelJob(id);
}

export async function retryJob(id: string): Promise<void> {
  return isTauri ? bridge.retryJob(id) : bridge.mockApi.retryJob(id);
}

export async function clearFinished(): Promise<void> {
  return isTauri ? bridge.clearFinished() : bridge.mockApi.clearFinished();
}

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  return bridge.pickFolder(defaultPath);
}

export async function subscribeJobs(
  onJob: (job: Job) => void,
  onQueue: (jobs: Job[]) => void,
): Promise<() => void> {
  return bridge.subscribeJobs(onJob, onQueue);
}
