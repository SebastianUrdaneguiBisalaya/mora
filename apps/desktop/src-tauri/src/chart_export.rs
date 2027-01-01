//! Keep cancellation available while a blocking worker renders a piece.
use mora_chart_export::{Error, Request};
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::{State, async_runtime::spawn_blocking, ipc::Channel};

/// Files currently being rendered, keyed by the caller's operation id.
#[derive(Default)]
pub struct Exports(Mutex<HashMap<String, Arc<AtomicBool>>>);

/// Signal readiness so an abort racing registration can be delivered again.
#[tauri::command]
pub async fn chart_export_write(
    exports: State<'_, Exports>,
    id: String,
    request: Request,
    on_progress: Channel<String>,
) -> Result<(), Error> {
    let flag = Arc::new(AtomicBool::new(false));
    exports
        .0
        .lock()
        .map_err(|_| Error::Io)?
        .insert(id.clone(), flag.clone());
    drop(on_progress.send("ready".into()));
    let result = spawn_blocking(move || request.write(&flag)).await;
    exports.0.lock().map_err(|_| Error::Io)?.remove(&id);
    result.map_err(|_| Error::Io)?
}

/// Cancel before the final rename.
#[tauri::command]
pub fn chart_export_cancel(exports: State<'_, Exports>, id: String) {
    if let Ok(active) = exports.0.lock()
        && let Some(flag) = active.get(&id)
    {
        flag.store(true, Ordering::Relaxed);
    }
}
