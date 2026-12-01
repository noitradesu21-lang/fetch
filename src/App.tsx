import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Job, Settings } from "./types";
import { getSettings, listJobs, subscribeJobs } from "./lib/api";
import { NewDownload } from "./components/NewDownload";
import { QueueView } from "./components/QueueView";
import { SettingsView } from "./components/SettingsView";
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  LogoMark,
  MoonIcon,
  QueueIcon,
  SettingsIcon,
  SunIcon,
} from "./components/Icons";
import { useTheme } from "./lib/theme";

type View = "new" | "queue" | "settings";

interface Toast {
  kind: "ok" | "error";
  text: string;
}

export default function App() {
  const [view, setView] = useState<View>("new");
  const { resolved, setTheme } = useTheme();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((kind: Toast["kind"], text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const onError = useCallback((message: string) => showToast("error", message), [showToast]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      try {
        const [loadedSettings, loadedJobs] = await Promise.all([getSettings(), listJobs()]);
        if (cancelled) return;
        setSettings(loadedSettings);
        setJobs(loadedJobs);
      } catch (err) {
        if (!cancelled) onError(String(err instanceof Error ? err.message : err));
      }
      unlisten = await subscribeJobs(
        (job) =>
          setJobs((current) => {
            const index = current.findIndex((j) => j.id === job.id);
            if (index === -1) return [job, ...current];
            const next = [...current];
            next[index] = job;
            return next;
          }),
        (queue) => setJobs(queue),
      );
      if (cancelled) unlisten?.();
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [onError]);

  const activeCount = jobs.filter((j) =>
    ["downloading", "merging", "queued", "paused"].includes(j.status),
  ).length;

  if (!settings) {
    return (
      <div className="boot">
        <LogoMark size={44} />
        <span>Starting Fetch…</span>
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <LogoMark size={30} />
          <div>
            <strong>fetch</strong>
            <span>Media downloader</span>
          </div>
        </div>

        <nav className="nav">
          <button
            className={view === "new" ? "nav-item active" : "nav-item"}
            onClick={() => setView("new")}
          >
            <DownloadIcon size={18} />
            New download
          </button>
          <button
            className={view === "queue" ? "nav-item active" : "nav-item"}
            onClick={() => setView("queue")}
          >
            <QueueIcon size={18} />
            Queue
            {activeCount > 0 && <span className="nav-badge">{activeCount}</span>}
          </button>
          <button
            className={view === "settings" ? "nav-item active" : "nav-item"}
            onClick={() => setView("settings")}
          >
            <SettingsIcon size={18} />
            Settings
          </button>
        </nav>

        <div className="sidebar-foot">
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {resolved === "dark" ? <SunIcon size={15} /> : <MoonIcon size={15} />}
            <span>{resolved === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
          <div className="foot-card">
            <span className="foot-dot" />
            <div>
              <strong>yt-dlp engine</strong>
              <span>Bundled · checked at launch</span>
            </div>
          </div>
          <p className="foot-note">No telemetry. Files stay on this PC.</p>
        </div>
      </aside>

      <main className="main">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            className="view-motion"
            initial={{ opacity: 0, y: 12, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.996, transition: { duration: 0.16, ease: "easeOut" } }}
            transition={{ type: "spring", stiffness: 320, damping: 32, mass: 0.9 }}
          >
            {view === "new" && (
              <NewDownload
                settings={settings}
                onQueued={(title) => {
                  showToast("ok", `Added “${title}” to the queue.`);
                  setView("queue");
                }}
                onOpenQueue={() => setView("queue")}
              />
            )}
            {view === "queue" && <QueueView jobs={jobs} onError={onError} />}
            {view === "settings" && (
              <SettingsView
                settings={settings}
                onSaved={(next) => {
                  setSettings(next);
                  showToast("ok", "Settings saved.");
                }}
                onError={onError}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {toast && (
        <motion.div
          className={`toast ${toast.kind}`}
          role="status"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        >
          {toast.kind === "ok" ? <CheckIcon size={16} /> : <AlertIcon size={16} />}
          <span>{toast.text}</span>
          <button className="toast-close" onClick={() => setToast(null)} aria-label="Dismiss">
            ×
          </button>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
