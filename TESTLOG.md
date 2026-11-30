# Test log

All commands run on **2026-11-30** (Asia/Shanghai) on the build host:

- Ubuntu 24.04, Linux 6.8 x86_64, 2 vCPU
- Node 26.12.1, npm 11.20.0, Rust 1.100.1
- yt-dlp nightly `2026.11.24.232653` (bundled, SHA-256 verified)
- FFmpeg/FFprobe 6.1.1 (system packages, Linux dev only)

Public media used for real transfers (YouTube/Vimeo are blocked from this
datacenter IP with a bot check):

- DASH: `https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd`
  (10 video-only H.264 renditions + 1 M4A audio; no duration, no sizes)
- HTTP: `https://media.w3.org/2010/05/sintel/trailer.mp4`

---

## 1. Front end tests and build

```console
$ npm test

 ✓ src/test/formats.test.ts (14 tests) 11ms
 ✓ src/test/validate.test.ts (7 tests) 7ms
 ✓ src/test/progress.test.ts (6 tests) 5ms
 ✓ src/test/fixtures.test.ts (3 tests) 7ms
 ✓ src/test/checksum.test.ts (4 tests) 5ms

 Test Files  5 passed (5)
      Tests  38 passed (38)
```

```console
$ npm run build

✓ 40 modules transformed.
dist/index.html                    0.39 kB │ gzip:  0.26 kB
dist/assets/index-ZSEMmC2J.css    20.41 kB │ gzip:  4.79 kB
dist/assets/index-rHlzVsfK.js    184.44 kB │ gzip: 58.67 kB
✓ built in 1.19s
```

`fixtures.test.ts` reads a trimmed **real** `yt-dlp -J` response for the DASH
manifest above and asserts the exact 1080p selector, one choice per resolution,
unknown sizes preserved, and the four audio choices.

---

## 2. Rust tests and app build

```console
$ cargo test --lib
...
test jobs::tests::accepts_one_merged_video ... ok
test jobs::tests::rejects_two_unmerged_streams ... ok
test jobs::tests::rejects_taller_than_requested ... ok
test jobs::tests::audio_only_must_not_contain_video ... ok
test jobs::tests::parses_progress_lines ... ok
test jobs::tests::ignores_part_files_when_collecting_outputs ... ok
test jobs::tests::humanizes_common_errors ... ok
test settings::tests::sanitizes_invalid_values ... ok
test settings::tests::keeps_valid_values ... ok
test updater::tests::parses_sha2_sums_file ... ok
test updater::tests::hashes_bytes_with_sha256 ... ok
test updater::tests::rejects_short_hashes ... ok

test result: ok. 17 passed; 0 failed
```

```console
$ cargo build
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 21.21s
```

The app was then launched for real with `npm run tauri:dev` under Xvfb
(`DISPLAY=:99`, 1180×780 window) and driven with `xdotool`. Screenshots are in
`docs/screenshots/`.

---

## 3. R1 — metadata and formats

Headless call through the same `jobs::fetch_info` used by the GUI:

```console
$ ./src-tauri/target/debug/fetch-smoke --info \
    "https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd"
OK bbb_30fps | bbb_30fps | duration=None | site=Some("Generic") | formats=11
```

GUI: pasted the URL, pressed **Fetch**. The preview showed `GENERIC`,
`8 resolutions · 4 audio formats · up to 2160p`, and the grouped picker
(`docs/screenshots/new-download.png`).

Invalid input renders a plain-language error instead of a stack trace:

```
That link is not a supported URL / not a valid URL…
```
→ UI banner: “That doesn't look like a web link. Paste a full URL starting with
http:// or https://.” (after the humanize fix below).

---

## 4. R2 — grouping, labels, size fallback

Covered by unit tests + the real-response fixture:

- filters `mhtml` storyboards, `has_drm`, and URL-less entries;
- groups 11 real formats into heights `2160, 1080, 720, 576, 432, 360, 270, 180`;
- produces one choice per codec family;
- size fallback tests: exact → approx → `duration*tbr*1000/8` → `null`;
- the real DASH response has no duration/filesize, so every choice renders
  “size unknown” while staying selectable (`docs/screenshots/new-download.png`);
- Advanced panel shows raw selector and format IDs, verified in the GUI.

---

## 5. R3 — download, merge, validate (real 180p and 1080p)

Headless smoke run (same args builder, process runner, FFprobe validation and
file move as the GUI):

```console
$ ./src-tauri/target/debug/fetch-smoke \
    "https://dash.akamaized.net/akamai/bbb_30fps/bbb_30fps.mpd" \
    "bv*[height<=180][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=180]+ba/b[height<=180]" \
    video mp4 - 180 /tmp/fetch-smoke-out
OK /tmp/fetch-smoke-out/bbb_30fps [bbb_30fps].mp4
ARGS --ignore-config --no-playlist --windows-filenames --trim-filenames 150
     --cache-dir …/Fetch/cache --socket-timeout 25 --progress --newline
     --progress-template PROG|… --print after_move:FILE|%(filepath)s
     --concurrent-fragments 4 -f "bv*[height<=180][vcodec^=avc1]+ba[ext=m4a]/…"
     --merge-output-format mp4 -P temp:…/work/<id>/tmp -P home:…/work/<id>
     -o "%(title)s [%(id)s].%(ext)s" <url>
```

Result: one file, 36,839,509 bytes, two streams (180p H.264 + AAC).

Full GUI acceptance path — **1080p MP4** selected, downloaded, merged, moved:

```console
$ ffprobe -v error -show_entries format=format_name,duration,size \
    -show_entries stream=codec_type,codec_name,height,width -of json \
    "/home/ubuntu/Videos/bbb_30fps [bbb_30fps].mp4"
{
  "streams": [
    { "codec_name": "h264", "codec_type": "video", "width": 1920, "height": 1080 },
    { "codec_name": "aac",  "codec_type": "audio" }
  ],
  "format": {
    "format_name": "mov,mp4,m4a,3gp,3g2,mj2",
    "duration": "634.566667",
    "size": "629281071"
  }
}
```

The job card showed **Complete** and “Saved to …/Videos/bbb_30fps [bbb_30fps].mp4”.
A second download of the same title produced `… (1).mp4` (collision handling).

Silent-unmerged protection is unit-tested: two output files are rejected with
“Video and audio streams were probably not merged”.

---

## 6. R4 — audio-only

MP3 (headless, same pipeline):

```console
$ ./src-tauri/target/debug/fetch-smoke <dash-url> "bestaudio/best" audio - mp3 - /tmp/fetch-audio-out
OK /tmp/fetch-audio-out/bbb_30fps [bbb_30fps].mp3
...
{ "streams": [{ "codec_name": "mp3", "codec_type": "audio" }],
  "format": { "format_name": "mp3", "duration": "634.320000" } }
```

“Best available” through the GUI (this also caught and fixed a bug where the
`audio-best` preset passed the container name `audio` instead of the encoder
`best`):

```console
$ ffprobe -v error -show_entries format=format_name,duration \
    -show_entries stream=codec_type,codec_name -of json \
    "/home/ubuntu/Videos/bbb_30fps [bbb_30fps].m4a"
{ "streams": [{ "codec_name": "aac", "codec_type": "audio" }],
  "format": { "format_name": "mov,mp4,m4a,3gp,3g2,mj2",
              "duration": "634.282667" } }
```

No video stream in either output.

---

## 7. R5 — progress, pause, resume, cancel, persistence

Progress template (after adding `--progress`, required because `--print`
implies quiet):

```console
$ yt-dlp … --progress --newline --progress-template "PROG|…"
PROG|705|NA|112800.0|0|NA|  0.6%
PROG|1729|NA|12963440.0|0|NA|  0.0%
```

GUI showed `Downloading · 108 MB · 23.7 MB/s · 8s left` (fragmented DASH has no
exact total, so the bar is indeterminate by design).

Pause → resume on a 2160p job:

```
status: downloading → paused (0 yt-dlp processes, work dir kept)
Resume → downloading → done
Saved to /home/ubuntu/Videos/bbb_30fps [bbb_30fps] (2).mp4
```

Resume from a partial file (direct HTTP, throttled, killed at ~12%):

```console
$ yt-dlp … -P home:/tmp/fetch-part-test … --limit-rate 100K <mp4>
[download]  12.3% of 4.17MiB at 99.98KiB/s ETA 00:37      ← killed here
$ yt-dlp … (same work dir, same args)
[download] Resuming download at byte 642047
[download] 100% of 4.17MiB in 00:00:00 at 65.01MiB/s
```

Cancel: process killed, `jobs.json` status `canceled`, and the per-job work dir
was removed (`work/` contained only an unrelated smoke folder afterwards).

Restart persistence (crafted `jobs.json` fed to `jobs::load_jobs`):

```console
$ ./src-tauri/target/debug/fetch-smoke --jobs-load
persist-1 paused Interrupted job
persist-2 queued Queued job
```

---

## 8. R6 — settings persistence

Changed “Concurrent downloads” to **1 at a time** and pressed **Save changes** in
the GUI; the file became:

```json
{
  "downloadDir": "/home/ubuntu/Videos",
  "filenameTemplate": "%(title)s [%(id)s].%(ext)s",
  "audioFormat": "mp3",
  "maxConcurrent": 1,
  "engineChannel": "nightly",
  "useJsRuntime": true,
  "keepPartialOnCancel": false
}
```

The arguments log confirms `--windows-filenames --trim-filenames 150` and
`-o "%(title)s [%(id)s].%(ext)s"` are passed to every download.

---

## 9. R7 — dev setup script (Linux)

```console
$ bash scripts/setup-dev.sh
Fetch dev setup (Linux)
  downloading …/.bin-tmp/yt-dlp
100 39.2M 100 39.2M … 14.3M
  verified yt-dlp_linux (2026.11.24.232653)

Binaries in …/fetch/bin:
yt-dlp

Next: npm install && npm run tauri:dev
$ bin/yt-dlp --version
2026.11.24.232653
```

The script downloads to a temp path, verifies SHA-256, then moves into `bin/`.
Windows branch (yt-dlp.exe, BtbN FFmpeg zip + DLLs, Deno zip) is implemented
but **not executed** here. Bundled-tools panel in the GUI showed yt-dlp, FFmpeg
and FFprobe green; Deno “Not found” on Linux (expected).

---

## 10. R8 — engine updater

Status/check against GitHub:

```console
$ ./src-tauri/target/debug/fetch-smoke --engine-check
{
  "version": "2026.11.24.232653",
  "path": ".../fetch/bin/yt-dlp",
  "channel": "nightly",
  "latestTag": "2026.11.24.232653",
  "updateAvailable": false,
  "error": null
}
```

Apply (downloads `yt-dlp_linux` + `SHA2-256SUMS` from the same tag, verifies,
smoke-tests, swaps atomically):

```console
$ ./src-tauri/target/debug/fetch-smoke --engine-apply
{
  "version": "2026.11.24.232653",
  "path": "/home/ubuntu/.local/share/Fetch/bin/yt-dlp",
  "channel": "nightly",
  "latestTag": "2026.11.24.232653",
  "updateAvailable": false,
  "error": null
}
$ ls -la ~/.local/share/Fetch/bin/
-rwxr-xr-x 41184416 yt-dlp
-rwxr-xr-x 41184416 yt-dlp.prev      # previous build kept
```

Rollback: the installed engine was replaced with `not-an-executable` and the
startup check was run:

```console
$ ./src-tauri/target/debug/fetch-smoke --engine-rollback
{ "version": "2026.11.24.232653", …, "error": null }
$ ~/.local/share/Fetch/bin/yt-dlp --version
2026.11.24.232653
$ cat ~/.config/Fetch/logs/engine.log
[1796037852] engine rolled back to the previous build after a failed version check
```

GUI: Settings → **Check for updates** → “The engine is up to date.”

---

## 11. Bugs found and fixed during testing

1. `--print after_move:` implies `--quiet`, so `--progress-template` produced no
   progress lines. Added explicit `--progress`.
2. Fragment downloads report a moving estimate and per-fragment byte counts;
   percentage was noisy. Percentage is now shown only with an exact
   `total_bytes`; otherwise the bar is indeterminate with bytes/speed/ETA.
3. `audio-best` passed container `audio` as the ffmpeg encoder. Added a separate
   `audioFormat` field (`best`), verified by a real M4A download.
4. Invalid URLs surfaced raw `[generic] … is not a valid URL`. Added
   humanisation in Rust and TypeScript.
5. Raw format table overlapped long format IDs. Fixed grid + ellipsis.
6. Tauri dev required `default-run = "fetch"` once the `fetch-smoke` binary
   existed.
7. Setup script wrote the Linux engine directly to `bin/`; an interrupted
   download left a partial file. It now downloads to a temp path and verifies
   before moving.

## 12. Not run / unverified

- Windows 10/11 VM: NSIS install, WebView2 bootstrapper, Deno sidecar, shared
  FFmpeg DLL layout, code signing, SmartScreen.
- YouTube/Vimeo/other real sites (bot checks from this IP).
- Native folder picker dialog (wired, not clicked in automation).
- Two simultaneous downloads (scheduler supports 1–2; tested with 1).
- Windows `--js-runtimes "deno:…"` path (no Deno on the Linux host).
- Release/LTO build and installer size measurement.

---

## 13. Rework pass (post-review, 2026-11-30 20:40)

Three fixes were applied after review:

1. `combine()` now always returns a `SizeEstimate`, including the case where a
   video has no size data and the site has **no audio formats at all**.
2. Video choices now pair audio with the output container: MP4 prefers M4A,
   WebM prefers WebM/Opus, and a mismatch switches the choice to the audio's
   native container instead of muxing Opus into MP4.
3. `startup_rollback()` now restores `.prev` when `yt-dlp` is missing (crash
   between the two renames), not only when it exists but fails `--version`.
4. Tauri window theme changed from `Dark` to `Light` to match the UI.

Regression proof for the two front-end defects — the same new tests were run
against the reverted implementation and then the fixed one:

```console
# old combine() + old container selection
Test Files  1 failed (1)
     Tests  4 failed | 14 passed (18)

# fixed code
Test Files  1 passed (1)
     Tests  18 passed (18)
```

Full suite after the rework:

```console
$ npm test
 Test Files  5 passed (5)
      Tests  38 passed (38)

$ cargo test --lib
test result: ok. 17 passed; 0 failed

$ npm run build
✓ built in 1.37s

$ cargo build
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 27.04s
```

New Rust tests cover the rollback decision matrix, including
`target missing + .prev present → Restore`.

## v0.2.0 — bright icon + signed app updates (2026-12-01)

- Icons regenerated from `icon-source.svg` with `tauri icon`: the previous
  generated icon was black (16–256 px frames), the new one is the mint→sky
  gradient with the dark arrow; verified by extracting the 256 px frame.
- `tauri-plugin-updater` 2 + `tauri-plugin-process` 2 wired in (Rust, JS,
  capabilities), `createUpdaterArtifacts: true`, endpoint
  `https://dl.senipuy.my.id/updates/latest.json`, pubkey in config.
- New Settings panel "App updates": installed version, one-click check,
  download progress, install and relaunch; auto-check 2.5 s after launch.
- Tests: `npm test` 38/38, `cargo test --lib` 17/17, `npm run build` OK.
- Windows cross-build (cargo-xwin, NSIS 3.09):
  `Fetch_0.2.0_x64-setup.exe` 108,887,404 bytes (103.84 MiB),
  SHA-256 d46e88b13bb2a543c24398a1c2ac347455fdf0178641d3555dc0bd292eac1ed1,
  updater signature `Fetch_0.2.0_x64-setup.exe.sig` (432 bytes) produced.
- Installer payload checked with 7-Zip: fetch.exe + 11 `bin/` sidecars, no
  `fetch-smoke` (moved to `src-tauri/examples/`).
- Not tested on Windows: install, first launch, an actual update round-trip.
  The manifest host does not exist yet.

## v0.3.0 — dark mode (2026-12-01)

- Light/dark/System theme with `src/lib/theme.ts`; system follows
  `prefers-color-scheme`, the choice persists in localStorage
  (`fetch-theme`), and the native title bar follows via
  `window.setTheme` (new capability `core:window:allow-set-theme`).
- Sidebar toggle (moon/sun) plus Settings → Appearance segmented control.
- Dark palette added as CSS-variable overrides; hardcoded light colors
  replaced with tokens (accent-soft/line, border-strong, danger-ink,
  scrollbar, skeleton, panel-2).
- Verified visually under Xvfb: dark launch (GTK dark) and toggle to light,
  both screenshots checked; no layout artifacts.
- Tests: 38/38 Vitest, `npm run build`, Windows cross-build 0.3.0.
  Installer: 108,887,811 bytes, SHA-256
  6c5974a570478f40afbcd19ef2fa791d4b8657e018546b79b5d6ea43ffff5a8c,
  updater signature generated.
- Not run on Windows; only the Linux build was exercised in the VM.

## v0.3.1 — icon format fix (2026-12-01)

The 0.3.0 Windows icon embedded PNG-compressed frames at 16–48 px; some
Windows shell surfaces (taskbar, shortcut tiles) do not decode those, so they
showed a stale/partial icon. `src-tauri/icons/icon.ico` is now written with
BMP frames for 16–128 px and PNG only at 256 px, from the bright gradient
source. Verified in the built exe with `wrestool`: 7 entries, 6 BMP + 1 PNG,
48 px render is the mint→sky tile with the dark arrow.

Installer `Fetch_0.3.1_x64-setup.exe`: 109,023,555 bytes, SHA-256
5907a4b06f95c38160a5c59dee1ec40d9f38b785146c8d2c60e1ed0cac7d87fc, updater
signature generated. Windows install still unverified here; Windows keeps an
icon cache, so a cache refresh (or unpin/re-pin) is needed after updating.
