//! Commands that connect the interface with the `mora-map-files` crate.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use mora_map_files::{Error, Progress, Result, catalog, download, read};
use tauri::{
    State,
    async_runtime::spawn_blocking,
    ipc::{Channel, Response},
};
use tokio::sync::Notify;

/// Maps being brought, by the identifier the interface gave them.
#[derive(Default)]
pub struct MapJobs(Mutex<HashMap<String, Arc<Notify>>>);

impl MapJobs {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, Arc<Notify>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Runs a job until it ends or `map_cancel` stops it.
    async fn run(
        &self,
        id: String,
        job: impl Future<Output = Result<Vec<u8>>>,
    ) -> Result<Response> {
        let stop = Arc::new(Notify::new());
        self.lock().insert(id.clone(), Arc::clone(&stop));
        let result = tokio::select! {
            result = job => result,
            () = stop.notified() => Err(Error::Cancelled),
        };
        self.lock().remove(&id);
        // As bytes, because a map is too long to be written as JSON.
        result.map(Response::new)
    }
}

/// Downloads the list of maps.
#[tauri::command]
pub async fn map_catalog() -> Result<Response> {
    catalog().await.map(Response::new)
}

/// Downloads a map and reports its progress.
#[tauri::command]
pub async fn map_download(
    jobs: State<'_, MapJobs>,
    id: String,
    url: String,
    on_progress: Channel<Progress>,
) -> Result<Response> {
    let job = download(&url, |progress| drop(on_progress.send(progress)));
    jobs.run(id, job).await
}

/// Reads a map of the user and reports its progress.
#[tauri::command]
pub async fn map_read(
    jobs: State<'_, MapJobs>,
    id: String,
    path: PathBuf,
    on_progress: Channel<Progress>,
) -> Result<Response> {
    let job = async {
        spawn_blocking(move || read(&path, |progress| drop(on_progress.send(progress))))
            .await
            .unwrap_or_else(|error| Err(Error::Io(std::io::Error::other(error))))
    };
    jobs.run(id, job).await
}

/// Stops a download or a reading. Nothing happens if it already ended.
#[tauri::command]
pub fn map_cancel(jobs: State<'_, MapJobs>, id: &str) {
    if let Some(stop) = jobs.lock().get(id) {
        stop.notify_one();
    }
}
