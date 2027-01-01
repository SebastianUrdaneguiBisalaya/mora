//! Commands that connect the interface with the `mora-storage` crate.

use std::sync::Arc;

use mora_storage::{Error, Result, Row, Statement, Storage};
use tauri::{State, async_runtime::spawn_blocking};

/// Storage shared by every command.
pub type SharedStorage = Arc<Storage>;

/// Opens the database and applies the missing migrations.
#[tauri::command]
pub async fn storage_open(
    storage: State<'_, SharedStorage>,
    migrations: Vec<String>,
) -> Result<()> {
    let storage = Arc::clone(&storage);
    blocking(move || storage.open(&migrations)).await
}

/// Runs statements in one transaction and returns the rows of each one.
#[tauri::command]
pub async fn storage_run(
    storage: State<'_, SharedStorage>,
    statements: Vec<Statement>,
) -> Result<Vec<Vec<Row>>> {
    let storage = Arc::clone(&storage);
    blocking(move || storage.run(&statements)).await
}

/// Returns the bytes the database takes on disk.
#[tauri::command]
pub async fn storage_size(storage: State<'_, SharedStorage>) -> Result<u64> {
    let storage = Arc::clone(&storage);
    blocking(move || storage.size()).await
}

/// Shows the folder of the database in the file manager. The interface cannot choose another.
#[tauri::command]
pub async fn storage_show_folder(storage: State<'_, SharedStorage>) -> Result<()> {
    let storage = Arc::clone(&storage);
    blocking(move || storage.show_folder()).await
}

/// `SQLite` blocks its thread, so it must not run on the async runtime.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    spawn_blocking(work)
        .await
        .unwrap_or_else(|error| Err(Error::Io(std::io::Error::other(error))))
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};
    use tauri::{
        Manager, WebviewWindow,
        ipc::{CallbackFn, InvokeBody},
        test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder},
        webview::InvokeRequest,
    };
    use tempfile::TempDir;

    use super::*;

    fn invoke(
        window: &WebviewWindow<MockRuntime>,
        command: &str,
        args: Value,
    ) -> std::result::Result<Value, Value> {
        let url = if cfg!(windows) {
            "http://tauri.localhost"
        } else {
            "tauri://localhost"
        };
        get_ipc_response(
            window,
            InvokeRequest {
                cmd: command.to_owned(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: url.parse().unwrap(),
                body: InvokeBody::Json(args),
                headers: tauri::http::HeaderMap::default(),
                invoke_key: INVOKE_KEY.to_owned(),
            },
        )
        .map(|body| body.deserialize().unwrap())
    }

    /// Uses the real capabilities, so it fails if the window loses its permissions.
    #[test]
    fn the_main_window_can_use_the_database() {
        let folder = TempDir::new().unwrap();
        let storage: SharedStorage = Arc::new(Storage::new(folder.path().join("mora.db")));
        let app = mock_builder()
            .manage(storage)
            .invoke_handler(tauri::generate_handler![
                storage_open,
                storage_run,
                storage_size
            ])
            .build(crate::context())
            .unwrap();
        let window = app.get_webview_window("main").unwrap_or_else(|| {
            tauri::WebviewWindowBuilder::new(&app, "main", tauri::WebviewUrl::default())
                .build()
                .unwrap()
        });

        let select = json!({ "statements": [{ "sql": "SELECT ? AS a", "params": [1] }] });
        assert_eq!(
            invoke(&window, "storage_run", select.clone()),
            Err(json!({ "code": "not-open", "message": "the database is not open" }))
        );
        assert_eq!(
            invoke(&window, "storage_open", json!({ "migrations": [] })),
            Ok(Value::Null)
        );
        assert_eq!(
            invoke(&window, "storage_run", select),
            Ok(json!([[{ "a": 1 }]]))
        );
        let size = invoke(&window, "storage_size", json!({})).unwrap();
        assert!(size.as_u64().unwrap() > 0);
    }
}
