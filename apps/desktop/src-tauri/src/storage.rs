//! Commands that connect the interface with the `mora-storage` crate.

use std::sync::Arc;

use mora_storage::{Changes, Error, Result, Row, Statement, Storage};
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

/// Copies the rows added to a table and removed from it to two new ones, and counts them.
#[tauri::command]
pub async fn storage_compare_rows(
    storage: State<'_, SharedStorage>,
    before: String,
    after: String,
    columns: Vec<(usize, usize)>,
    added: String,
    removed: String,
) -> Result<Changes> {
    let storage = Arc::clone(&storage);
    blocking(move || storage.compare_rows(&before, &after, &columns, &added, &removed)).await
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
    fn the_main_window_can_use_its_commands() {
        let folder = TempDir::new().unwrap();
        let storage: SharedStorage = Arc::new(Storage::new(folder.path().join("mora.db")));
        let app = mock_builder()
            .manage(storage)
            .manage(crate::chart_export::Exports::default())
            .manage(crate::file_import::Imports::default())
            .manage(crate::map_files::MapJobs::default())
            .manage(crate::updates::Updates::default())
            .manage(mora_agent_server::AgentServer::new(
                folder.path().join("agent-key"),
            ))
            .invoke_handler(tauri::generate_handler![
                storage_open,
                storage_run,
                storage_compare_rows,
                storage_size,
                crate::agent_server::agent_server_start,
                crate::agent_server::agent_server_check_port,
                crate::agent_server::agent_server_stop,
                crate::agent_server::agent_server_answer,
                crate::agent_server::agent_server_renew_token,
                crate::chart_export::chart_export_show_folder,
                crate::file_import::file_import_start,
                crate::file_import::file_import_cancel,
                crate::file_import::file_import_look_at,
                crate::map_files::map_download,
                crate::map_files::map_read,
                crate::map_files::map_cancel,
                crate::typefaces::typeface_read,
                crate::file_import::file_import_image,
                crate::updates::update_download,
                crate::updates::update_install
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
        let request = json!({
            "rowsId": "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c11",
            "origin": { "text": "n\n1\n" },
            "sheet": null,
            "dayFirst": true
        });
        let imported = invoke(
            &window,
            "file_import_start",
            json!({ "request": request, "onProgress": "__CHANNEL__:0" }),
        );
        assert_eq!(
            imported,
            Ok(json!({
                "columns": [{ "name": "n", "type": "number", "samples": [] }],
                "rowCount": 1,
                "file": null
            }))
        );
        let nothing = invoke(&window, "file_import_cancel", json!({ "rowsId": "other" }));
        assert_eq!(nothing, Ok(Value::Null));
        let missing = json!({ "path": folder.path().join("none.csv") });
        assert_eq!(
            invoke(&window, "file_import_look_at", missing),
            Ok(Value::Null)
        );
        let compared = invoke(
            &window,
            "storage_compare_rows",
            json!({
                "before": "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c11",
                "after": "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c11",
                "columns": [[0, 0]],
                "added": "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c12",
                "removed": "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c13"
            }),
        );
        assert_eq!(compared, Ok(json!({ "added": 0, "removed": 0 })));
        // Allowed, but nothing was exported there.
        let shown = json!({ "folder": folder.path() });
        assert_eq!(
            invoke(&window, "chart_export_show_folder", shown),
            Err(json!("io"))
        );
        let started = invoke(
            &window,
            "agent_server_start",
            json!({ "port": 0, "onMessage": "__CHANNEL__:1" }),
        )
        .unwrap();
        let checked = invoke(&window, "agent_server_check_port", json!({ "port": 0 }));
        assert_eq!(checked, Ok(json!({ "isFree": true, "suggestion": null })));
        let token = invoke(&window, "agent_server_renew_token", json!({})).unwrap();
        assert_ne!(started["token"], token);
        let answer = json!({ "status": 200, "contentType": null, "body": "" });
        let late = json!({ "id": 1, "answer": answer });
        assert_eq!(
            invoke(&window, "agent_server_answer", late),
            Ok(Value::Null)
        );
        assert_eq!(
            invoke(&window, "agent_server_stop", json!({})),
            Ok(Value::Null)
        );
        // Allowed, but not from another server.
        let elsewhere = json!({
            "id": "1", "url": "https://example.com/a.geojson", "onProgress": "__CHANNEL__:3"
        });
        let refused = invoke(&window, "map_download", elsewhere).unwrap_err();
        assert_eq!(refused["code"], "not-allowed");
        let none = folder.path().join("none.geojson");
        let absent = json!({ "id": "2", "path": none, "onProgress": "__CHANNEL__:4" });
        let unread = invoke(&window, "map_read", absent).unwrap_err();
        assert_eq!(unread["code"], "io");
        assert_eq!(
            invoke(&window, "map_cancel", json!({ "id": "1" })),
            Ok(Value::Null)
        );
        let absent = json!({ "path": folder.path().join("none.ttf") });
        let unread = invoke(&window, "typeface_read", absent).unwrap_err();
        assert_eq!(unread["code"], "io");
        let absent = json!({ "path": folder.path().join("none.png") });
        let unread = invoke(&window, "file_import_image", absent).unwrap_err();
        assert_eq!(unread["code"], "io");
        // Allowed, but no new version was found.
        let nothing = json!({ "code": "nothing", "message": "there is no new version" });
        let progress = json!({ "onProgress": "__CHANNEL__:2" });
        assert_eq!(
            invoke(&window, "update_download", progress),
            Err(nothing.clone())
        );
        assert_eq!(invoke(&window, "update_install", json!({})), Err(nothing));
        let size = invoke(&window, "storage_size", json!({})).unwrap();
        assert!(size.as_u64().unwrap() > 0);
    }
}
