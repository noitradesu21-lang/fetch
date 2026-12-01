import { AnimatePresence, motion } from "framer-motion";
import type { Job, JobStatus } from "../types";
import { formatBytes, formatEta, formatSpeed } from "../lib/formatBytes";
import { cancelJob, clearFinished, pauseJob, resumeJob, retryJob } from "../lib/api";
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  PauseIcon,
  PlayIcon,
  QueueIcon,
  RetryIcon,
} from "./Icons";

interface Props {
  jobs: Job[];
  onError: (message: string) => void;
}

const STATUS_LABEL: Record<JobStatus, string> = {
  queued: "Queued",
  downloading: "Downloading",
  merging: "Merging",
  paused: "Paused",
  done: "Complete",
  error: "Failed",
  canceled: "Canceled",
};

function StatusPill({ status }: { status: JobStatus }) {
  return <span className={`status-pill ${status}`}>{STATUS_LABEL[status]}</span>;
}

export function QueueView({ jobs, onError }: Props) {
  const active = jobs.filter((j) => ["downloading", "merging", "queued", "paused"].includes(j.status));
  const finished = jobs.filter((j) => ["done", "error", "canceled"].includes(j.status));

  async function guard(action: Promise<void>) {
    try {
      await action;
    } catch (err) {
      onError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    }
  }

  return (
    <div className="view queue-view">
      <header className="view-head">
        <div>
          <p className="eyebrow">Queue</p>
          <h1>Downloads</h1>
          <p className="sub">
            {jobs.length === 0
              ? "Nothing in progress."
              : `${active.length} active · ${finished.length} finished`}
          </p>
        </div>
        {finished.length > 0 && (
          <button className="ghost" onClick={() => guard(clearFinished())}>
            Clear finished
          </button>
        )}
      </header>

      {jobs.length === 0 && (
        <div className="empty-state">
          <div className="empty-art">
            <QueueIcon size={38} />
          </div>
          <h2>The queue is empty</h2>
          <p>Add a link from New download. Jobs keep running while you browse.</p>
        </div>
      )}

      {jobs.length > 0 && (
        <div className="queue-stats">
          <span className="stat"><strong>{active.length}</strong> active</span>
          <span className="stat"><strong>{jobs.filter((j) => j.status === "paused").length}</strong> paused</span>
          <span className="stat"><strong>{jobs.filter((j) => j.status === "done").length}</strong> complete</span>
          <span className="stat"><strong>{jobs.filter((j) => j.status === "error").length}</strong> failed</span>
        </div>
      )}

      <div className="job-list">
        <AnimatePresence initial={false}>
        {jobs.map((job) => {
          const p = job.progress;
          const percent = p?.percent ?? null;
          const indeterminate =
            job.status === "downloading" && (p?.indeterminate || percent === null);
          const merging = job.status === "merging";
          return (
            <motion.article
              layout
              className={`job-card ${job.status}`}
              key={job.id}
              initial={{ opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.18 } }}
              transition={{ type: "spring", stiffness: 320, damping: 30 }}
            >
              <div className="job-thumb">
                {job.thumbnail ? (
                  <img src={job.thumbnail} alt="" />
                ) : (
                  <div className="thumb-fallback">
                    <DownloadIcon size={22} />
                  </div>
                )}
              </div>
              <div className="job-body">
                <div className="job-top">
                  <div className="job-title-wrap">
                    <h3 title={job.title}>{job.title}</h3>
                    <div className="job-sub">
                      <span className={`kind-tag ${job.kind}`}>
                        {job.kind === "audio" ? "Audio" : "Video"}
                      </span>
                      <span className="preset">{job.presetLabel}</span>
                      {job.attempt > 1 && <span className="attempt">attempt {job.attempt}</span>}
                    </div>
                  </div>
                  <StatusPill status={job.status} />
                </div>

                {(job.status === "downloading" || merging) && (
                  <div className="progress-block">
                    <div className={`progress-track ${indeterminate ? "indeterminate" : ""}`}>
                      <div
                        className="progress-fill"
                        style={{ width: indeterminate ? "35%" : `${percent ?? 0}%` }}
                      />
                    </div>
                    <div className="progress-meta">
                      <span className="progress-stage">
                        {merging ? "Merging video and audio…" : p?.stage ?? "Starting…"}
                      </span>
                      <span className="progress-nums">
                        {!indeterminate && percent !== null && `${percent.toFixed(1)}%`}
                        {p?.downloaded != null && (
                          <span className="muted">
                            {" "}
                            {formatBytes(p.downloaded)}
                            {p.total ? ` / ${formatBytes(p.total)}` : ""}
                          </span>
                        )}
                        {p?.speed ? <span className="muted"> · {formatSpeed(p.speed)}</span> : null}
                        {p?.eta ? <span className="muted"> · {formatEta(p.eta)}</span> : null}
                      </span>
                    </div>
                  </div>
                )}

                {job.status === "paused" && (
                  <p className="job-note">
                    Paused{percent !== null ? ` at ${percent.toFixed(0)}%` : ""}. Resume continues
                    from the partial file.
                  </p>
                )}

                {job.status === "error" && job.error && (
                  <div className="job-error">
                    <AlertIcon size={15} />
                    <span>{job.error}</span>
                  </div>
                )}

                {job.status === "done" && job.outputPath && (
                  <p className="job-done">
                    <CheckIcon size={14} /> Saved to <span className="mono">{job.outputPath}</span>
                  </p>
                )}

                <div className="job-actions">
                  {(job.status === "downloading" || job.status === "merging" || job.status === "queued") && (
                    <>
                      {job.status !== "queued" && (
                        <button className="mini" onClick={() => guard(pauseJob(job.id))}>
                          <PauseIcon size={14} /> Pause
                        </button>
                      )}
                      <button className="mini danger" onClick={() => guard(cancelJob(job.id))}>
                        <CloseIcon size={14} /> Cancel
                      </button>
                    </>
                  )}
                  {job.status === "paused" && (
                    <>
                      <button className="mini accent" onClick={() => guard(resumeJob(job.id))}>
                        <PlayIcon size={14} /> Resume
                      </button>
                      <button className="mini danger" onClick={() => guard(cancelJob(job.id))}>
                        <CloseIcon size={14} /> Cancel
                      </button>
                    </>
                  )}
                  {(job.status === "error" || job.status === "canceled") && (
                    <button className="mini accent" onClick={() => guard(retryJob(job.id))}>
                      <RetryIcon size={14} /> Retry
                    </button>
                  )}
                </div>
              </div>
            </motion.article>
          );
        })}
        </AnimatePresence>
      </div>
    </div>
  );
}
