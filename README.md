# Fetch

A Windows-first desktop front end for [yt-dlp](https://github.com/yt-dlp/yt-dlp).
Paste a link, pick a resolution, get a playable file. Built with **Tauri v2 +
React + TypeScript**, a **single portable executable**, and sidecar binaries
(`yt-dlp`, FFmpeg/FFprobe, Deno).

Status: **R1–R8 implemented and exercised on Linux.** Windows packaging is
configured but not executed in this pass (no Windows host here). See
[Known gaps](#known-gaps--untested).

The UI follows the supplied concept: light, calm, green accent, minimum window
width 1000 px. UI concept: <https://backend.composio.dev/api/v3/sl/BqdbErm7qp>

![screenshot](docs/screenshots/new-download.png)

## Quick start (Linux development)

Tested on Ubuntu 24.04, Node 26, Rust 1.100, yt-dlp nightly
`2026.11.24.232653`, FFmpeg 6.1.

```bash
# 1. System packages for Tauri + media
sudo apt-get update
sudo apt-get install -y \
  build-essential pkg-config curl wget file libssl-dev \
  libgtk-3-dev libwebkit2gtk-4.1-dev libjavascriptcoregtk-4.1-dev \
  libsoup-3.0-dev libayatana-appindicator3-dev librsvg2-dev patchelf ffmpeg

# 2. Rust (if missing)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

# 3. Dependencies + pinned sidecars (SHA-256 verified)
npm install
bash scripts/setup-dev.sh

# 4. Run
npm run tauri:dev
```

`npm run dev` alone opens the UI in a normal browser with sample data (useful
for UI work); downloads and engine calls only work inside Tauri.

## Build the Windows portable executable

Requirements: Windows 10/11 x64, Node 20+, Rust (MSVC toolchain), Visual Studio
Build Tools with the C++ workload, and Git Bash (for the setup script).

```bash
npm install
bash scripts/setup-dev.sh      # fetches yt-dlp.exe, FFmpeg, Deno into bin\
npm run tauri:build
```

Output:

```
src-tauri\target\release\fetch.exe (ship it as Fetch_<version>_x64-portable.exe)
```

Configuration already in `src-tauri/tauri.conf.json`:

- `bundle.targets: ["nsis"]`
- `bundle.windows.nsis.installMode: "currentUser"` — installs under
  `%LOCALAPPDATA%\Programs\Fetch`, **no UAC/admin**.
- `bundle.windows.webviewInstallMode` — Evergreen WebView2 bootstrapper,
  silent, so clean Windows 10 images work.
- `bundle.resources: { "../bin/*": "bin/" }` — the sidecars ship **inside** the
  portable build. On first launch Fetch downloads them to `%LOCALAPPDATA%\Fetch\bin`
  (existing files are never overwritten, so engine updates survive reinstalls).

**Code signing is not configured.** Unsigned builds trigger SmartScreen. Before
public distribution add an Authenticode certificate and the Tauri signing
fields, for example:

```jsonc
"bundle": {
  "windows": {
    "certificateThumbprint": "…",
    "digestAlgorithm": "sha256",
    "timestampUrl": "http://timestamp.digicert.com"
  }
}
```

The app auto-updater (`tauri-plugin-updater`) is **not** part of this MVP; only
the **engine** updater is implemented (R8).

## Where files live

| | Windows | Linux (dev) |
|---|---|---|
| Binaries, work dirs, cache | `%LOCALAPPDATA%\Fetch\{bin,work,cache}` | `~/.local/share/Fetch/{bin,work,cache}` |
| Settings, queue, logs | `%APPDATA%\Fetch\{config.json,jobs.json,logs}` | `~/.config/Fetch/…` |

No registry writes, no admin install, no writes next to `Program Files`.

## How it works

```
React UI  ──invoke/event──  Rust core (Tauri)
                              ├─ sidecar.rs  locate/preflight, first-run copy
                              ├─ jobs.rs     metadata, queue, process, validate
                              ├─ updater.rs  GitHub release → SHA-256 → swap
                              └─ settings.rs config.json persistence
                                        │
                                        ├─ bin/yt-dlp(.exe)
                                        ├─ bin/ffmpeg(.exe) / ffprobe(.exe)
                                        └─ bin/deno(.exe)
```

- **Metadata (R1)** — `yt-dlp -J --skip-download --no-warnings --ignore-config
  --no-playlist`, parsed into title/duration/thumbnail/site/formats.
- **Formats (R2)** — storyboards (`mhtml`), `has_drm`, and url-less entries are
  dropped; rows are grouped by height, one choice per codec family. Size chain:
  `filesize` → `filesize_approx` → `duration × tbr × 1000 / 8` (“~”) →
  “size unknown”. Raw IDs are only in **Advanced**. Implemented in
  `src/lib/formats.ts` (pure, unit-tested).
- **Video (R3)** — H.264-first chain:
  `bv*[height<=N][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=N]+ba/b[height<=N]`
  plus `--merge-output-format mp4`. AV1/VP9 are offered as “smaller file”.
  FFmpeg and FFprobe are preflighted **before** transfer. Downloads go to a
  per-job work dir; after the process exits Fetch asserts **exactly one** output
  file and runs `ffprobe` before moving it to the destination. Exit code 0 alone
  is never treated as success (`src/lib/validate.ts`, `jobs.rs::validate`).
- **Audio (R4)** — `-x --audio-format mp3|m4a|opus|best`; output validated to
  have an audio stream and no video stream.
- **Queue (R5)** — one process per job, max 1–2 concurrent, progress from
  `--newline --progress-template` (adds `--progress`, required because
  `--print` implies quiet). Indeterminate when totals are unknown. Pause kills
  the process and keeps the work dir; resume re-runs with `--continue` (verified
  resuming from a `.part` at byte 642047). Cancel kills and deletes the work
  dir unless “keep partial files” is enabled. Queue persists in `jobs.json`;
  an interrupted job is restored as **paused**.
- **Settings (R6)** — native folder picker (`tauri-plugin-dialog`), filename
  template default `%(title)s [%(id)s].%(ext)s`, remembered defaults,
  `--windows-filenames --trim-filenames 150`.
- **Sidecars (R7)** — `bin/yt-dlp.exe`, `ffmpeg.exe`, `ffprobe.exe`,
  `deno.exe`; `--js-runtimes "deno:<path>"` when Deno exists; explicit
  `--cache-dir`, `-P temp:<work>/tmp`, always `--ignore-config`.
  `scripts/setup-dev.sh` fetches the pinned artifacts below with SHA-256 checks.
- **Engine updater (R8)** — GitHub Releases API
  (`yt-dlp/yt-dlp-nightly-builds`, or stable), downloads `yt-dlp.exe` and
  `SHA2-256SUMS` from the **same tag**, verifies SHA-256, writes `.new`,
  smoke-tests `--version`, swaps atomically and keeps `.prev`. On startup a
  broken engine is rolled back automatically. `yt-dlp -U` is never used.

### Pinned development binaries

| Artifact | Version | SHA-256 |
|---|---|---|
| `yt-dlp.exe` | nightly `2026.11.24.232653` | `8c794d80…6f8b0` |
| `yt-dlp_linux` | nightly `2026.11.24.232653` | `4796c133…7b42a` |
| FFmpeg (BtbN, win64-lgpl-shared) | `n9.1-7-gb19b76de55` | `5f152750…31361` |
| Deno (`deno-x86_64-pc-windows-msvc.zip`) | `v2.9.8` | `cba84b26…d93bf` |

Full hashes and source links are in `THIRD_PARTY_NOTICES.md`; license texts are
in `licenses/`.

## Requirements status

| # | Requirement | Status | Evidence |
|---|---|---|---|
| R1 | URL → metadata + formats | Done | Real `yt-dlp -J` against a public DASH manifest; UI shows title/site/duration/8 resolutions |
| R2 | Plain format labels, grouping, size fallback, Advanced | Done | 38 TS unit tests, including a trimmed real response; UI screenshot |
| R3 | Download, H.264-first, merge, validate output | Done | Real 1080p H.264+AAC merge: 629,281,071-byte MP4, ffprobe height 1080, one file |
| R4 | Audio-only MP3/M4A/Opus/Best | Done | Real MP3 (19 MB) and “Best available” (M4A, AAC only) downloads validated |
| R5 | Queue, progress, pause/resume/cancel/retry, persistence | Done | Real GUI pause → resume → complete; cancel removed work dir; `jobs.json` restart test; ≥1 concurrent tested |
| R6 | Folder, filename template, remembered defaults | Done | GUI save wrote `maxConcurrent: 1` to `config.json`; native picker wired (not clicked in automation) |
| R7 | Ship engine, FFmpeg, JS runtime | Linux verified; Windows **untested** | Sidecar preflight/health UI; setup script verified both checksummed downloads; Windows payload/NSIS untested |
| R8 | Own updater: checksum + smoke test + atomic swap + rollback | Done | Real update from GitHub; `.prev` created; corrupted engine rolled back and logged |

## Tests

```bash
npm test                 # 38 tests
cd src-tauri && cargo test --lib   # 17 tests
npm run build            # tsc + vite
cargo build              # debug app
```

The suite covers format filtering/grouping/selector strings, size fallback,
checksum-file parsing, output validation (including the two-unmerged-stream
case), progress parsing, settings sanitising and error humanisation. Real command
outputs are recorded in [`TESTLOG.md`](TESTLOG.md).

## Security and privacy

- No telemetry, no accounts, no network calls except the engine and the
  GitHub update check.
- `--ignore-config` always: a user's yt-dlp config cannot change behaviour.
- Args are passed as arrays (no shell string), one process per job, per-job
  temp dir, process killed on cancel.
- No DRM handling; `has_drm` formats are filtered out.
- Cookies are never read unless the user opts into `--cookies-from-browser`
  (not implemented in this MVP).
- The updater pins `github.com/yt-dlp` over TLS and verifies SHA-256 from the
  same release; this protects against truncation/mirror tampering, not a
  compromised upstream account.

## Known gaps / untested

1. **Windows packaging** — single portable executable, self-updating,
   Deno sidecar, DLL layout, code signing and SmartScreen were not executed
   (no Windows host). Config is present in `tauri.conf.json`.
2. **YouTube/Vimeo** from this datacenter IP hit “Sign in to confirm you're not
   a bot” / “web client only works when logged-in”. Real-site testing used
   public DASH/HTTP media instead. Site matrix belongs to QA (M1).
3. **Two concurrent jobs** are implemented and configurable, but the GUI test
   exercised one at a time. Add a concurrency test with two throttled URLs.
4. **Deno path** — no Deno on the Linux dev host, so `--js-runtimes` was not
   exercised live; it is added only when `bin/deno(.exe)` exists.
5. **Native folder picker** — wired through `tauri-plugin-dialog` but not
   clicked in the automated run.
6. **Pause/resume on fragmented DASH/HLS** keeps the work dir, but yt-dlp may
   re-fetch some fragments. Direct HTTP downloads resume from the `.part`
   offset (verified).
7. **Progress percentage** for fragmented streams is indeterminate by design:
   yt-dlp reports per-fragment bytes and a moving estimate, so Fetch shows
   bytes/speed/ETA instead of a false percentage.
8. **Icon** is a placeholder generated from an SVG.
9. **Should/Could requirements** (subtitles R9, playlists R10, cookies R11,
   presets R12, raw args R13, clipboard R14, archive R15) are out of this MVP.

## Next tasks

1. **M1 Windows proof:** clean Windows 11 VM, per-user install, sidecar
   preflight, 1080p merge, updater swap, notices page, offline launch error.
2. Add code signing and publish SHA-256 checksums with releases.
3. QA top-20-site matrix with cookie import; fix per-site error copy.
4. Exercise two-way concurrency and large-queue virtualisation.
5. App auto-update via `tauri-plugin-updater` (separate from engine updates).
6. Subtitles (R9), playlist selection (R10), explicit cookie opt-in (R11).
7. Harden updater: optional signature pinning/rollback telemetry, proxy support.

## Repository layout

```
src/                 React UI + pure logic (formats, checksum, validate, progress)
src/test/            Vitest suites + trimmed real yt-dlp fixture
src-tauri/src/       Rust core: jobs, sidecar, updater, settings, paths
src-tauri/examples/  fetch-smoke: headless harness for real engine tests
scripts/setup-dev.sh pinned sidecar download + checksum verification
licenses/            GPL-3.0, LGPL-2.1, Deno MIT
THIRD_PARTY_NOTICES.md
TESTLOG.md
```

## License

Fetch's own code is MIT licensed — see [`LICENSE`](LICENSE). Bundled third-party
tools keep their own licenses; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Themes

Fetch has a light and a dark theme plus a **System** option that follows
Windows. Switch with the button at the bottom of the sidebar, or in
Settings → Appearance. The choice is stored per user (`localStorage`
key `fetch-theme`); the native window title bar follows it through
`window.setTheme` (capability `core:window:allow-set-theme`). Colors live in
CSS variables in `src/styles.css`; the dark palette is the
`:root[data-theme="dark"]` block.

## App updates

Fetch updates itself with Tauri's signed updater (`tauri-plugin-updater`,
plus `tauri-plugin-process` to relaunch).

- The public key lives in `src-tauri/tauri.conf.json` under
  `plugins.updater.pubkey`. The matching private key is **not** in this
  repository; keep it offline and back it up. Losing it means you can never
  update installed copies. Anyone with it can sign installers as you.
- Endpoint: `https://dl.senipuy.my.id/updates/latest.json`
  (`plugins.updater.endpoints`).
- `bundle.createUpdaterArtifacts: true` makes every build write
  `Fetch_<version>_x64-setup.exe.sig` next to the installer.
- In the app: Settings → App updates shows the installed version, checks
  automatically 2.5 s after launch, and installs with one click. Windows
  exits the app while the passive installer runs.

### Building a signed release

```bash
export TAURI_SIGNING_PRIVATE_KEY=/absolute/path/to/fetch-updater.key
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD='…'
CARGO_BUILD_JOBS=2 npx tauri build --runner cargo-xwin \
  --target x86_64-pc-windows-msvc --bundles nsis
```

### Publishing an update

1. Upload the new `Fetch_<version>_x64-setup.exe` to
   `https://dl.senipuy.my.id/updates/`.
2. Write `latest.json` next to it, with the **contents** of the `.sig` file
   in `platforms.windows-x86_64.signature` and the installer URL in `url`
   (see `release-0.2.0/latest.json`). Replace the old file atomically.
3. Apps on an older version will find it on their next launch.

Note: builds before 0.2.0 shipped without the updater, so they need 0.2.0
installed manually once. From 0.2.0 on, updates are automatic.

