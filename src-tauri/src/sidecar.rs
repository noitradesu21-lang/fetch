use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::paths;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub name: String,
    pub path: Option<String>,
    pub version: Option<String>,
    pub ok: bool,
    pub error: Option<String>,
}

pub fn which(name: &str) -> Option<PathBuf> {
    let exe = paths::exe_name(name);
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join(&exe);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Locate a bundled sidecar first, then a development `bin/` folder, then PATH.
pub fn resolve(name: &str) -> Option<PathBuf> {
    let file = paths::exe_name(name);
    let bundled = paths::bin_dir().join(&file);
    if bundled.is_file() {
        return Some(bundled);
    }

    let mut dev_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(dir) = std::env::var("FETCH_BIN_DIR") {
        dev_dirs.push(PathBuf::from(dir));
    }
    if let Ok(cwd) = std::env::current_dir() {
        dev_dirs.push(cwd.join("bin"));
        dev_dirs.push(cwd.join("..").join("bin"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            dev_dirs.push(dir.join("bin"));
            dev_dirs.push(dir.join("..").join("..").join("..").join("bin"));
        }
    }
    for dir in dev_dirs {
        let candidate = dir.join(&file);
        if candidate.is_file() {
            return Some(candidate);
        }
        if !cfg!(windows) {
            let plain = dir.join(name);
            if plain.is_file() {
                return Some(plain);
            }
        }
    }

    which(name)
}

/// Build a child process with the Windows console window suppressed.
pub fn command(program: &Path) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    command
}

pub fn version_of(path: &Path, flag: &str) -> Result<String, String> {
    let output = command(path)
        .arg(flag)
        .output()
        .map_err(|e| format!("could not run {}: {e}", path.display()))?;
    if !output.status.success() {
        return Err(format!(
            "{} exited with {}",
            path.display(),
            output.status.code().unwrap_or(-1)
        ));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let first = stdout
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("");
    if first.is_empty() {
        return Err("no version output".to_string());
    }
    Ok(first.to_string())
}

pub fn probe_one(name: &str) -> ToolStatus {
    let path = resolve(name);
    let Some(path) = path else {
        return ToolStatus {
            name: name.to_string(),
            path: None,
            version: None,
            ok: false,
            error: Some("Not found".to_string()),
        };
    };
    let flag = if name == "ffmpeg" || name == "ffprobe" {
        "-version"
    } else {
        "--version"
    };
    match version_of(&path, flag) {
        Ok(version) => ToolStatus {
            name: name.to_string(),
            path: Some(path.to_string_lossy().to_string()),
            version: Some(version),
            ok: true,
            error: None,
        },
        Err(error) => ToolStatus {
            name: name.to_string(),
            path: Some(path.to_string_lossy().to_string()),
            version: None,
            ok: false,
            error: Some(error),
        },
    }
}

pub fn probe_all() -> Vec<ToolStatus> {
    ["yt-dlp", "ffmpeg", "ffprobe", "deno"]
        .iter()
        .map(|name| probe_one(name))
        .collect()
}

pub fn engine_path() -> Option<PathBuf> {
    resolve("yt-dlp")
}

pub fn engine_version() -> Option<String> {
    engine_path().and_then(|path| version_of(&path, "--version").ok())
}

/// Arguments shared by metadata and download invocations.
pub fn base_args(use_js_runtime: bool) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "--ignore-config".into(),
        "--no-playlist".into(),
        "--windows-filenames".into(),
        "--trim-filenames".into(),
        "150".into(),
        "--cache-dir".into(),
        paths::cache_dir().to_string_lossy().to_string(),
        "--socket-timeout".into(),
        "25".into(),
    ];
    if use_js_runtime {
        if let Some(deno) = resolve("deno") {
            args.push("--js-runtimes".into());
            args.push(format!("deno:{}", deno.to_string_lossy()));
        }
    }
    args
}

/// First-run copy of the binaries shipped as bundle resources into the
/// writable per-user bin folder. Existing files are never overwritten, so an
/// engine update survives app restarts and reinstalls.
pub fn install_bundled(app: &tauri::AppHandle) {
    use tauri::Manager;
    let Ok(resource_dir) = app.path().resource_dir() else {
        return;
    };
    let source = resource_dir.join("bin");
    if !source.is_dir() {
        return;
    }
    let target_dir = paths::bin_dir();
    let _ = std::fs::create_dir_all(&target_dir);
    let Ok(entries) = std::fs::read_dir(&source) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let target = target_dir.join(entry.file_name());
        if target.exists() {
            continue;
        }
        if std::fs::copy(&path, &target).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(
                    &target,
                    std::fs::Permissions::from_mode(0o755),
                );
            }
        }
    }
}
