//! Commands that connect the interface with the `mora-file-import` crate.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, PoisonError, atomic::AtomicBool, atomic::Ordering},
};

use mora_file_import::{
    Error, FileState, Imported, Progress, Request, Result, import, look_at, read_image,
};
use tauri::{
    State,
    async_runtime::spawn_blocking,
    ipc::{Channel, Response},
};

use crate::storage::SharedStorage;

/// Imports in progress, by the identifier of their rows.
#[derive(Default)]
pub struct Imports(Mutex<HashMap<String, Arc<AtomicBool>>>);

impl Imports {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Arc<AtomicBool>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Imports a file or a pasted table and reports its progress.
#[tauri::command]
pub async fn file_import_start(
    storage: State<'_, SharedStorage>,
    imports: State<'_, Imports>,
    request: Request,
    on_progress: Channel<Progress>,
) -> Result<Imported> {
    let id = request.rows_id.clone();
    let cancelled = Arc::new(AtomicBool::new(false));
    imports.lock().insert(id.clone(), Arc::clone(&cancelled));
    let storage = Arc::clone(&storage);
    let result = spawn_blocking(move || {
        import(&storage, &request, &cancelled, &mut |progress| {
            // The window may have been reloaded. The import does not depend on it.
            drop(on_progress.send(progress));
        })
    })
    .await;
    imports.lock().remove(&id);
    result.unwrap_or_else(|error| Err(Error::Io(std::io::Error::other(error))))
}

/// Stops an import. Nothing happens if it already ended.
#[tauri::command]
pub fn file_import_cancel(imports: State<'_, Imports>, rows_id: &str) {
    if let Some(cancelled) = imports.lock().get(rows_id) {
        cancelled.store(true, Ordering::Relaxed);
    }
}

/// Size and last change of a file, or nothing if it is not there.
#[tauri::command]
pub async fn file_import_look_at(path: PathBuf) -> Result<Option<FileState>> {
    // The file may be on a slow network drive.
    spawn_blocking(move || look_at(&path))
        .await
        .map_err(|error| Error::Io(std::io::Error::other(error)))
}

/// Reads a PNG or JPEG of the user, as bytes.
#[tauri::command]
pub async fn file_import_image(path: PathBuf) -> Result<Response> {
    spawn_blocking(move || read_image(&path))
        .await
        .unwrap_or_else(|error| Err(Error::Io(std::io::Error::other(error))))
        .map(Response::new)
}
