//! Keep cancellation available while a blocking worker renders a piece.
use mora_chart_export::{Error, Request, show_folder};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::{State, async_runtime::spawn_blocking, ipc::Channel};

/// Files currently being rendered, keyed by the caller's operation id.
#[derive(Default)]
pub struct Exports {
    active: Mutex<HashMap<String, Arc<AtomicBool>>>,
    /// Folders with files of this session, the only ones that can be shown.
    folders: Mutex<HashSet<PathBuf>>,
}

/// Signal readiness so an abort racing registration can be delivered again.
#[tauri::command]
pub async fn chart_export_write(
    exports: State<'_, Exports>,
    id: String,
    request: Request,
    on_progress: Channel<String>,
) -> Result<(), Error> {
    let flag = Arc::new(AtomicBool::new(false));
    let folder = request.folder.clone();
    exports
        .active
        .lock()
        .map_err(|_| Error::Io)?
        .insert(id.clone(), flag.clone());
    drop(on_progress.send("ready".into()));
    let result = spawn_blocking(move || request.write(&flag)).await;
    exports.active.lock().map_err(|_| Error::Io)?.remove(&id);
    result.map_err(|_| Error::Io)??;
    exports
        .folders
        .lock()
        .map_err(|_| Error::Io)?
        .insert(folder);
    Ok(())
}

/// Cancel before the final rename.
#[tauri::command]
pub fn chart_export_cancel(exports: State<'_, Exports>, id: String) {
    if let Ok(active) = exports.active.lock()
        && let Some(flag) = active.get(&id)
    {
        flag.store(true, Ordering::Relaxed);
    }
}

/// Show a folder that received an export. The interface cannot open another.
#[tauri::command]
pub async fn chart_export_show_folder(
    exports: State<'_, Exports>,
    folder: PathBuf,
) -> Result<(), Error> {
    if !exports
        .folders
        .lock()
        .map_err(|_| Error::Io)?
        .contains(&folder)
    {
        return Err(Error::Io);
    }
    spawn_blocking(move || show_folder(&folder))
        .await
        .map_err(|_| Error::Io)?
}
