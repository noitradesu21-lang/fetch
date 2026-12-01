pub mod jobs;
pub mod portable_update;
pub mod paths;
pub mod settings;
pub mod sidecar;
pub mod updater;

use std::sync::Arc;

use tauri::{AppHandle, State};

use jobs::{Inner, Job, JobSpec, VideoInfo};
use settings::Settings;
use sidecar::ToolStatus;
use portable_update::PortableStatus;
use updater::EngineStatus;

pub struct AppState(pub Arc<Inner>);

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Settings {
    state
        .0
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn save_settings(
    state: State<'_, AppState>,
    app: AppHandle,
    settings: Settings,
) -> Result<Settings, String> {
    let sanitized = settings.sanitized();
    settings::save(&sanitized)?;
    {
        let mut current = state
            .0
            .settings
            .lock()
            .map_err(|_| "settings lock poisoned")?;
        *current = sanitized.clone();
    }
    jobs::kick(state.0.clone(), app);
    Ok(sanitized)
}

#[tauri::command]
async fn fetch_formats(state: State<'_, AppState>, url: String) -> Result<VideoInfo, String> {
    let settings = state
        .0
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    match tauri::async_runtime::spawn_blocking(move || jobs::fetch_info(&url, &settings)).await {
        Ok(result) => result,
        Err(error) => Err(format!("Metadata task failed: {error}")),
    }
}

#[tauri::command]
async fn probe_binaries() -> Vec<ToolStatus> {
    // Spawns --version for four tools; keep it off the main thread so the
    // window does not stutter when Settings opens.
    tauri::async_runtime::spawn_blocking(sidecar::probe_all)
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn engine_status(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    let settings = state
        .0
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let channel = settings.engine_channel.clone();
    Ok(
        match tauri::async_runtime::spawn_blocking(move || updater::status(&settings)).await {
            Ok(result) => result,
            Err(error) => EngineStatus {
                version: None,
                path: None,
                channel,
                latest_tag: None,
                update_available: false,
                error: Some(format!("Engine check failed: {error}")),
            },
        },
    )
}

#[tauri::command]
async fn check_engine_update(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    let settings = state
        .0
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let channel = settings.engine_channel.clone();
    Ok(
        match tauri::async_runtime::spawn_blocking(move || updater::check(&settings)).await {
            Ok(result) => result,
            Err(error) => EngineStatus {
                version: None,
                path: None,
                channel,
                latest_tag: None,
                update_available: false,
                error: Some(format!("Engine update check failed: {error}")),
            },
        },
    )
}

#[tauri::command]
async fn apply_engine_update(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    let settings = state
        .0
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    match tauri::async_runtime::spawn_blocking(move || updater::apply(&settings)).await {
        Ok(result) => result,
        Err(error) => Err(format!("Update task failed: {error}")),
    }
}

#[tauri::command]
fn portable_status() -> PortableStatus {
    portable_update::status()
}

#[tauri::command]
async fn check_portable_update() -> PortableStatus {
    // Fetches the manifest over the network; keep it off the main thread.
    match tauri::async_runtime::spawn_blocking(portable_update::check).await {
        Ok(result) => result,
        Err(error) => PortableStatus {
            portable: portable_update::is_portable(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            latest_version: None,
            update_available: false,
            error: Some(format!("Portable update check failed: {error}")),
        },
    }
}

#[tauri::command]
async fn apply_portable_update(app: AppHandle) -> Result<PortableStatus, String> {
    match tauri::async_runtime::spawn_blocking(move || portable_update::apply(&app)).await {
        Ok(result) => result,
        Err(error) => Err(format!("Portable update task failed: {error}")),
    }
}

#[tauri::command]
fn list_jobs(state: State<'_, AppState>) -> Vec<Job> {
    state
        .0
        .jobs
        .lock()
        .map(|jobs| jobs.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn enqueue_job(
    state: State<'_, AppState>,
    app: AppHandle,
    spec: JobSpec,
) -> Result<Job, String> {
    jobs::enqueue(&state.0, &app, spec)
}

#[tauri::command]
fn pause_job(state: State<'_, AppState>, app: AppHandle, id: String) -> Result<(), String> {
    jobs::pause(&state.0, &app, &id)
}

#[tauri::command]
fn resume_job(state: State<'_, AppState>, app: AppHandle, id: String) -> Result<(), String> {
    jobs::resume(&state.0, &app, &id)
}

#[tauri::command]
fn cancel_job(state: State<'_, AppState>, app: AppHandle, id: String) -> Result<(), String> {
    jobs::cancel(&state.0, &app, &id)
}

#[tauri::command]
fn retry_job(state: State<'_, AppState>, app: AppHandle, id: String) -> Result<(), String> {
    jobs::retry(&state.0, &app, &id)
}

#[tauri::command]
fn clear_finished(state: State<'_, AppState>, app: AppHandle) {
    jobs::clear_finished(&state.0, &app);
}

pub fn run() {
    let _ = paths::ensure_dirs();
    updater::startup_rollback();
    portable_update::startup_cleanup();

    let settings = settings::load();
    let jobs = jobs::load_jobs();
    let inner = Inner::new(settings, jobs);
    let state = AppState(inner.clone());

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            fetch_formats,
            probe_binaries,
            engine_status,
            check_engine_update,
            apply_engine_update,
            portable_status,
            check_portable_update,
            apply_portable_update,
            list_jobs,
            enqueue_job,
            pause_job,
            resume_job,
            cancel_job,
            retry_job,
            clear_finished
        ])
        .setup(move |app| {
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            sidecar::install_bundled(app.handle());
            let handle = app.handle().clone();
            let inner = inner.clone();
            std::thread::spawn(move || {
                jobs::kick(inner, handle);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Fetch");
}
