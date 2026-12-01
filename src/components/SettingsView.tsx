import { useEffect, useRef, useState } from "react";
import type { EngineStatus, Settings, ToolStatus } from "../types";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useTheme } from "../lib/theme";
import {
  applyEngineUpdate,
  applyPortableUpdate,
  checkEngineUpdate,
  checkPortableUpdate,
  portableStatus,
  engineStatus,
  pickFolder,
  probeBinaries,
  saveSettings,
} from "../lib/api";
import {
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  FolderIcon,
  RefreshIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
} from "./Icons";

interface Props {
  settings: Settings;
  onSaved: (settings: Settings) => void;
  onError: (message: string) => void;
}

export function SettingsView({ settings, onSaved, onError }: Props) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tools, setTools] = useState<ToolStatus[] | null>(null);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [engineBusy, setEngineBusy] = useState<"check" | "apply" | null>(null);
  const [engineNote, setEngineNote] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState("");
  const [appUpdate, setAppUpdate] = useState<Update | null>(null);
  const [appBusy, setAppBusy] = useState<"check" | "install" | null>(null);
  const [appProgress, setAppProgress] = useState<{ done: number; total: number } | null>(null);
  const [appNote, setAppNote] = useState<string | null>(null);
  const [portable, setPortable] = useState(false);
  const [portableLatest, setPortableLatest] = useState<string | null>(null);
  const autoChecked = useRef(false);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    setDraft(settings);
    setDirty(false);
  }, [settings]);

  useEffect(() => {
    void refreshTools();
    void refreshEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    void getVersion()
      .then((version) => {
        if (alive) setAppVersion(version);
      })
      .catch(() => undefined);
    const timer = window.setTimeout(() => {
      if (!alive || autoChecked.current) return;
      autoChecked.current = true;
      void handleAppCheck(true);
    }, 2500);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }

  async function refreshTools() {
    setToolsLoading(true);
    try {
      setTools(await probeBinaries());
    } catch (err) {
      onError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setToolsLoading(false);
    }
  }

  async function refreshEngine() {
    try {
      setEngine(await engineStatus());
    } catch (err) {
      setEngineNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    }
  }

  async function handleBrowse() {
    try {
      const folder = await pickFolder(draft.downloadDir);
      if (folder) update("downloadDir", folder);
    } catch (err) {
      onError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const saved = await saveSettings(draft);
      onSaved(saved);
      setDirty(false);
    } catch (err) {
      onError(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setSaving(false);
    }
  }

  async function handleCheck() {
    setEngineBusy("check");
    setEngineNote(null);
    try {
      const status = await checkEngineUpdate();
      setEngine(status);
      if (status.error) setEngineNote(status.error);
      else if (status.updateAvailable) setEngineNote(`Engine ${status.latestTag} is available.`);
      else setEngineNote("The engine is up to date.");
    } catch (err) {
      setEngineNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setEngineBusy(null);
    }
  }

  async function handleUpdate() {
    setEngineBusy("apply");
    setEngineNote("Downloading and verifying the engine…");
    try {
      const status = await applyEngineUpdate();
      setEngine(status);
      setEngineNote(
        status.updateAvailable
          ? "Update finished, but a newer build is still listed. Check again."
          : `Engine updated to ${status.version ?? "the latest build"}.`,
      );
    } catch (err) {
      setEngineNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    } finally {
      setEngineBusy(null);
    }
  }

  async function handleAppCheck(quiet = false) {
    setAppBusy("check");
    if (!quiet) setAppNote(null);
    try {
      const p = await portableStatus().catch(() => null);
      if (p?.portable) {
        setPortable(true);
        const status = await checkPortableUpdate();
        setPortableLatest(status.updateAvailable ? (status.latestVersion ?? null) : null);
        if (status.error) {
          if (!quiet) setAppNote(status.error);
        } else if (status.updateAvailable) {
          setAppNote(`Fetch ${status.latestVersion} is available.`);
        } else if (!quiet) {
          setAppNote("Fetch is up to date.");
        }
        return;
      }
      const update = await check();
      setAppUpdate(update);
      if (update) {
        setAppNote(`Fetch ${update.version} is available.`);
      } else if (!quiet) {
        setAppNote("Fetch is up to date.");
      }
    } catch (err) {
      if (!quiet) {
        setAppNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
      }
    } finally {
      setAppBusy(null);
    }
  }

  async function handleAppInstall() {
    if (portable) {
      if (!portableLatest) return;
      setAppBusy("install");
      setAppNote("Downloading and verifying the update… Fetch will restart.");
      try {
        await applyPortableUpdate();
        // Only reached when no swap happened (already current); on a real
        // update the app exits and relaunches itself.
        setAppBusy(null);
        setPortableLatest(null);
        setAppNote("Fetch is up to date.");
      } catch (err) {
        setAppBusy(null);
        setAppNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
      }
      return;
    }
    if (!appUpdate) return;
    setAppBusy("install");
    setAppProgress({ done: 0, total: 0 });
    setAppNote("Downloading and verifying the update…");
    try {
      let done = 0;
      let total = 0;
      await appUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          done += event.data.chunkLength;
        }
        setAppProgress({ done, total });
      });
      setAppNote("Update installed. Restarting Fetch…");
      await relaunch();
    } catch (err) {
      setAppBusy(null);
      setAppNote(String(err instanceof Error ? err.message : err).replace(/^Error:\s*/, ""));
    }
  }

  return (
    <div className="view settings-view">
      <header className="view-head">
        <div>
          <p className="eyebrow">Settings</p>
          <h1>Preferences</h1>
          <p className="sub">Stored on this device. No accounts, no telemetry.</p>
        </div>
        <button className="primary" disabled={!dirty || saving} onClick={handleSave}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </header>

      <div className="settings-grid">
        <section className="panel">
          <h2>
            <SunIcon size={17} /> Appearance
          </h2>
          <div className="segmented" role="group" aria-label="Theme">
            {(["system", "light", "dark"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`seg ${theme === option ? "active" : ""}`}
                onClick={() => setTheme(option)}
              >
                {option === "system" ? "System" : option === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
          <p className="panel-note">System follows Windows. The choice applies immediately.</p>
        </section>

        <section className="panel">
          <h2>
            <FolderIcon size={17} /> Downloads
          </h2>
          <label className="field">
            <span>Destination folder</span>
            <div className="input-row">
              <input
                value={draft.downloadDir}
                onChange={(e) => update("downloadDir", e.target.value)}
                spellCheck={false}
              />
              <button className="ghost" type="button" onClick={handleBrowse}>
                Browse…
              </button>
            </div>
          </label>
          <label className="field">
            <span>Filename template</span>
            <input
              value={draft.filenameTemplate}
              onChange={(e) => update("filenameTemplate", e.target.value)}
              spellCheck={false}
              className="mono"
            />
            <small>
              Default <code>%(title)s [%(id)s].%(ext)s</code>. Windows-safe names are enforced and
              trimmed to 150 characters.
            </small>
          </label>
          <div className="field-row">
            <label className="field">
              <span>Default audio format</span>
              <select
                value={draft.audioFormat}
                onChange={(e) => update("audioFormat", e.target.value)}
              >
                <option value="mp3">MP3</option>
                <option value="m4a">M4A (AAC)</option>
                <option value="opus">Opus</option>
                <option value="best">Best available</option>
              </select>
            </label>
            <label className="field">
              <span>Concurrent downloads</span>
              <select
                value={draft.maxConcurrent}
                onChange={(e) => update("maxConcurrent", Number(e.target.value))}
              >
                <option value={1}>1 at a time</option>
                <option value={2}>2 at a time</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.keepPartialOnCancel}
              onChange={(e) => update("keepPartialOnCancel", e.target.checked)}
            />
            <span>Keep partial files when a download is canceled</span>
          </label>
        </section>

        <section className="panel">
          <h2>
            <SettingsIcon size={17} /> Engine
          </h2>
          <div className="engine-head">
            <div>
              <span className="label">yt-dlp</span>
              <div className="engine-version mono">{engine?.version ?? "not found"}</div>
            </div>
            <span className={`health-dot ${engine?.version ? "ok" : "bad"}`} />
          </div>
          <div className="field-row">
            <label className="field">
              <span>Update channel</span>
              <select
                value={draft.engineChannel}
                onChange={(e) => update("engineChannel", e.target.value)}
              >
                <option value="nightly">Nightly (recommended)</option>
                <option value="stable">Stable</option>
              </select>
            </label>
            <label className="field">
              <span>JavaScript runtime</span>
              <select
                value={draft.useJsRuntime ? "on" : "off"}
                onChange={(e) => update("useJsRuntime", e.target.value === "on")}
              >
                <option value="on">Use bundled Deno</option>
                <option value="off">Disabled</option>
              </select>
            </label>
          </div>
          <p className="panel-note">
            Updates are fetched from GitHub Releases, checked against the matching SHA-256 file,
            smoke-tested, then swapped in atomically. The previous build stays as a rollback.
          </p>
          <div className="button-row">
            <button className="ghost" onClick={handleCheck} disabled={engineBusy !== null}>
              <RefreshIcon size={15} />
              {engineBusy === "check" ? "Checking…" : "Check for updates"}
            </button>
            {engine?.updateAvailable && (
              <button className="primary" onClick={handleUpdate} disabled={engineBusy !== null}>
                {engineBusy === "apply" ? "Updating…" : `Update to ${engine.latestTag ?? "latest"}`}
              </button>
            )}
          </div>
          {engineNote && <div className="engine-note">{engineNote}</div>}
        </section>

        <section className="panel">
          <h2>
            <DownloadIcon size={17} /> App updates
          </h2>
          <div className="engine-head">
            <div>
              <span className="label">Fetch</span>
              <div className="engine-version mono">{appVersion || "…"}</div>
            </div>
            <span className={`health-dot ${appUpdate || portableLatest ? "bad" : "ok"}`} />
          </div>
          <p className="panel-note">
            Updates are signed and verified before they install. Fetch checks automatically when
            it starts.
          </p>
          {appProgress && appBusy === "install" && (
            <div className="engine-note">
              {appProgress.total
                ? `${Math.round((appProgress.done / appProgress.total) * 100)}% of ${(
                    appProgress.total /
                    1024 /
                    1024
                  ).toFixed(1)} MB`
                : "Starting download…"}
            </div>
          )}
          <div className="button-row">
            <button
              className="ghost"
              onClick={() => void handleAppCheck()}
              disabled={appBusy !== null}
            >
              <RefreshIcon size={15} />
              {appBusy === "check" ? "Checking…" : "Check for updates"}
            </button>
            {(appUpdate || portableLatest) && appBusy !== "install" && (
              <button className="primary" onClick={() => void handleAppInstall()}>
                Update to {appUpdate?.version ?? portableLatest}
              </button>
            )}
          </div>
          {appNote && <div className="engine-note">{appNote}</div>}
        </section>

        <section className="panel wide">
          <div className="panel-head-row">
            <h2>
              <ShieldIcon size={17} /> Bundled tools
            </h2>
            <button className="ghost small" onClick={refreshTools} disabled={toolsLoading}>
              <RefreshIcon size={14} /> {toolsLoading ? "Checking…" : "Recheck"}
            </button>
          </div>
          <div className="tool-list">
            {(tools ?? []).map((tool) => (
              <div className="tool-row" key={tool.name}>
                <span className={`health-dot ${tool.ok ? "ok" : "bad"}`} />
                <span className="tool-name">{tool.name}</span>
                <span className="tool-version mono">{tool.version ?? tool.error ?? "not found"}</span>
                <span className="tool-path mono" title={tool.path ?? ""}>
                  {tool.path ?? "—"}
                </span>
                {tool.ok ? <CheckIcon size={14} /> : <CloseIcon size={14} />}
              </div>
            ))}
            {!tools && <div className="inline-empty">Checking bundled tools…</div>}
          </div>
          <p className="panel-note">
            Binaries live in the app's <code>bin</code> folder. On Windows:{" "}
            <code>%LOCALAPPDATA%\Fetch\bin</code>. Nothing is installed system-wide and no admin
            rights are used.
          </p>
        </section>

        <section className="panel wide about">
          <h2>About Fetch</h2>
          <p>
            Fetch is a desktop front end for yt-dlp. Version 0.1.0. No telemetry, no accounts, no
            DRM handling. You are responsible for the rights to content you download.
          </p>
          <p className="mono small">
            THIRD_PARTY_NOTICES.md · yt-dlp (GPLv3+ binary) · FFmpeg (LGPL) · Deno (MIT)
          </p>
        </section>
      </div>
    </div>
  );
}
