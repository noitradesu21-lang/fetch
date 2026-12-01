import { useEffect, useMemo, useRef, useState } from "react";
import { motion, type Variants } from "framer-motion";
import type { FormatChoice, Settings, VideoInfo } from "../types";
import { buildCatalog, advancedFormats } from "../lib/formats";
import { formatBytes, formatDuration } from "../lib/formatBytes";
import { enqueueJob, fetchFormats } from "../lib/api";
import {
  AlertIcon,
  ChevronIcon,
  DownloadIcon,
  FilmIcon,
  LinkIcon,
  MusicIcon,
  SparkIcon,
} from "./Icons";

interface Props {
  settings: Settings;
  onQueued: (title: string) => void;
  onOpenQueue: () => void;
}

type Tab = "video" | "audio";

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 340, damping: 30 } },
};

function quickPresets(catalog: import("../types").FormatCatalog) {
  const all = catalog.groups.flatMap((g) => g.choices);
  const pick = (height: number) =>
    all.find((c) => c.height === height && c.codecFamily === "h264") ?? null;
  return [
    { label: "Best quality", choice: all[0] ?? null },
    { label: "1080p MP4", choice: pick(1080) },
    { label: "720p MP4", choice: pick(720) },
    { label: "Audio MP3", choice: catalog.audio.find((a) => a.key === "audio-mp3") ?? null },
  ];
}

export function NewDownload({ settings, onQueued, onOpenQueue }: Props) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [tab, setTab] = useState<Tab>("video");
  const [selected, setSelected] = useState<FormatChoice | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [queued, setQueued] = useState(false);
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const catalog = useMemo(() => (info ? buildCatalog(info) : null), [info]);

  useEffect(() => {
    if (!catalog) return;
    if (tab === "video") {
      const preferred =
        catalog.groups
          .flatMap((g) => g.choices)
          .find((c) => c.height === 1080 && c.codecFamily === "h264") ??
        catalog.groups[0]?.choices[0] ??
        null;
      setSelected(preferred);
    } else {
      setSelected(catalog.audio[0] ?? null);
    }
  }, [catalog, tab]);

  async function handleFetch(event?: React.FormEvent) {
    event?.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Paste a video link to get started.");
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    setSelected(null);
    setQueued(false);
    try {
      const result = await fetchFormats(trimmed);
      setInfo(result);
      setTab("video");
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setLoading(false);
    }
  }

  async function handleAdd() {
    if (!info || !selected) return;
    setAdding(true);
    setError(null);
    try {
      await enqueueJob({
        url: info.webpage_url || url.trim(),
        title: info.title || "Untitled",
        thumbnail: info.thumbnail,
        kind: selected.kind,
        presetLabel: selected.label,
        selector: selected.selector,
        audioFormat: selected.kind === "audio" ? (selected.audioFormat ?? selected.container) : null,
        mergeFormat: selected.mergeFormat ?? null,
        maxHeight: selected.height ?? null,
      });
      setQueued(true);
      onQueued(info.title || "Download");
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="view new-download">
      <header className="view-head">
        <div>
          <p className="eyebrow">New download</p>
          <h1>Start a download</h1>
          <p className="sub">
            Paste a video or playlist URL. Fetch checks available formats before
            anything downloads.
          </p>
        </div>
      </header>

      <form className="url-bar" onSubmit={handleFetch}>
        <LinkIcon size={20} className="url-icon" />
        <input
          ref={inputRef}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (queued) setQueued(false);
          }}
          placeholder="https://www.youtube.com/watch?v=..."
          spellCheck={false}
          aria-label="Video link"
        />
        {url && (
          <button
            type="button"
            className="ghost icon-only"
            aria-label="Clear link"
            onClick={() => {
              setUrl("");
              setInfo(null);
              setError(null);
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
        <button className="primary" type="submit" disabled={loading}>
          {loading ? <span className="spinner" /> : <SparkIcon size={17} />}
          {loading ? "Fetching" : "Fetch"}
        </button>
      </form>

      {error && (
        <div className="notice error" role="alert">
          <AlertIcon size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="skeleton-card">
          <div className="skeleton thumb" />
          <div className="skeleton-lines">
            <div className="skeleton line w70" />
            <div className="skeleton line w40" />
            <div className="skeleton line w55" />
          </div>
        </div>
      )}

      {!info && !loading && !error && (
        <div className="empty-state">
          <div className="empty-art">
            <DownloadIcon size={40} />
          </div>
          <h2>Paste link to begin.</h2>
          <p>
            Fetch reads the title, thumbnail and every available quality before
            anything is downloaded. Nothing is fetched until you press Fetch.
          </p>
          <div className="chips">
            <span className="chip">YouTube</span>
            <span className="chip">Vimeo</span>
            <span className="chip">SoundCloud</span>
            <span className="chip">1,000+ sites</span>
          </div>
        </div>
      )}

      {info && catalog && (
        <div className="fetched">
          <motion.article
            className="media-card"
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
          >
            {info.thumbnail ? (
              <img className="thumb" src={info.thumbnail} alt="" />
            ) : (
              <div className="thumb placeholder">
                <FilmIcon size={34} />
              </div>
            )}
            <div className="media-meta">
              <div className="site-row">
                <span className="site-badge">{info.site ?? "Web"}</span>
                {info.is_live && <span className="live-badge">Live</span>}
                {typeof info.duration === "number" && info.duration > 0 && (
                  <span className="duration">{formatDuration(info.duration)}</span>
                )}
              </div>
              <h2 title={info.title}>{info.title}</h2>
              <p className="url-echo" title={info.webpage_url ?? url}>
                {info.webpage_url ?? url}
              </p>
              <div className="media-stats">
                <span>{catalog.groups.length} resolutions</span>
                <span>·</span>
                <span>{catalog.audio.length} audio formats</span>
                {catalog.maxHeight && (
                  <>
                    <span>·</span>
                    <span>up to {catalog.maxHeight}p</span>
                  </>
                )}
              </div>
            </div>
          </motion.article>

          <section className="picker">
            <div className="picker-head">
              <div className="tabs" role="tablist">
                <button
                  role="tab"
                  aria-selected={tab === "video"}
                  className={tab === "video" ? "tab active" : "tab"}
                  onClick={() => setTab("video")}
                >
                  <FilmIcon size={16} /> Video
                </button>
                <button
                  role="tab"
                  aria-selected={tab === "audio"}
                  className={tab === "audio" ? "tab active" : "tab"}
                  onClick={() => setTab("audio")}
                >
                  <MusicIcon size={16} /> Audio only
                </button>
              </div>
              <span className="picker-hint">
                {tab === "video" ? "H.264 first for compatibility" : "Extracted with ffmpeg"}
              </span>
            </div>

            <div className="preset-row">
              <span className="preset-label">Quick preset</span>
              {quickPresets(catalog).map((preset) => (
                <button
                  key={preset.label}
                  className={
                    preset.choice && selected?.key === preset.choice.key
                      ? "preset-chip active"
                      : "preset-chip"
                  }
                  onClick={() => {
                    if (!preset.choice) return;
                    setTab(preset.choice.kind === "audio" ? "audio" : "video");
                    setSelected(preset.choice);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {tab === "video" && (
              <motion.div
                className="format-groups"
                variants={stagger}
                initial="hidden"
                animate="show"
                key="video"
              >
                {catalog.groups.map((group) => (
                  <motion.div className="format-group" variants={item} key={group.height}>
                    <div className="group-label">{group.label}</div>
                    <div className="choice-row">
                      {group.choices.map((choice) => (
                        <button
                          key={choice.key}
                          className={
                            selected?.key === choice.key ? "choice selected" : "choice"
                          }
                          onClick={() => setSelected(choice)}
                        >
                          <span className="choice-main">
                            <span className="choice-codec">
                              {choice.container.toUpperCase()} · {choice.codec}
                            </span>
                            <span className="choice-size">
                              {choice.sizeBytes === null
                                ? "size unknown"
                                : `${choice.sizeApprox ? "~" : ""}${formatBytes(choice.sizeBytes)}`}
                            </span>
                          </span>
                          <span className="choice-badges">
                            {choice.badge && <span className="mini-badge">{choice.badge}</span>}
                            {choice.smaller && (
                              <span className="mini-badge smaller">smaller file</span>
                            )}
                          </span>
                          {selected?.key === choice.key && <span className="chosen-dot" />}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ))}
                {catalog.groups.length === 0 && (
                  <div className="inline-empty">
                    No video formats were offered. Try the audio-only tab.
                  </div>
                )}
              </motion.div>
            )}

            {tab === "audio" && (
              <motion.div
                className="choice-grid"
                variants={stagger}
                initial="hidden"
                animate="show"
                key="audio"
              >
                {catalog.audio.map((choice) => (
                  <button
                    key={choice.key}
                    className={selected?.key === choice.key ? "choice selected" : "choice"}
                    onClick={() => setSelected(choice)}
                  >
                    <span className="choice-main">
                      <span className="choice-codec">{choice.label}</span>
                      <span className="choice-size">
                        {choice.sizeBytes === null
                          ? "size unknown"
                          : `${choice.sizeApprox ? "~" : ""}${formatBytes(choice.sizeBytes)}`}
                      </span>
                    </span>
                    {selected?.key === choice.key && <span className="chosen-dot" />}
                  </button>
                ))}
              </motion.div>
            )}

            <button className="advanced-toggle" onClick={() => setAdvanced(!advanced)}>
              <ChevronIcon size={15} className={advanced ? "rot" : ""} />
              Advanced
              <span className="advanced-note">raw format IDs and engine selector</span>
            </button>

            {advanced && (
              <div className="advanced-panel">
                <div className="selector-box">
                  <span className="label">Selector</span>
                  <code>{selected?.selector ?? "—"}</code>
                </div>
                <div className="raw-table">
                  <div className="raw-head">
                    <span>Format</span>
                    <span>Kind</span>
                    <span>Res</span>
                    <span>Container</span>
                    <span>Codecs</span>
                  </div>
                  {advancedFormats(info.formats).map((f) => (
                    <div className="raw-row" key={f.format_id}>
                      <span className="mono raw-id" title={f.format_id}>
                        {f.format_id}
                      </span>
                      <span>{f.height ? "video" : "audio"}</span>
                      <span>{f.height ? `${f.height}p` : "—"}</span>
                      <span>{(f.ext ?? "?").toUpperCase()}</span>
                      <span className="mono small raw-codecs" title={`${f.vcodec ?? "-"} / ${f.acodec ?? "-"}`}>
                        {`${f.vcodec ?? "-"} / ${f.acodec ?? "-"}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="download-bar">
              <div className="dest">
                <span className="dest-label">
                  Selected{selected ? ` · ${selected.label}` : ""}
                </span>
                <span className="dest-path" title={settings.downloadDir}>
                  {settings.downloadDir || "Choose a folder in Settings"}
                </span>
                <span className="dest-template mono">{settings.filenameTemplate}</span>
              </div>
              <button
                className="primary large"
                disabled={!selected || adding || queued}
                onClick={handleAdd}
              >
                <DownloadIcon size={18} />
                {queued
                  ? "Added to queue"
                  : adding
                    ? "Adding…"
                    : selected?.sizeBytes
                      ? `Download ${selected.sizeApprox ? "~" : ""}${formatBytes(selected.sizeBytes)}`
                      : "Download"}
              </button>
            </div>
            {queued && (
              <button className="link-btn" onClick={onOpenQueue}>
                View in queue →
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
