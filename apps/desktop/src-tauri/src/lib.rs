//! Tauri shell of Mora. It only wires the crates in `crates/` to Tauri commands.

#![warn(missing_docs)]

mod chart_export;
mod file_import;
mod storage;

use std::sync::Arc;

use mora_storage::Storage;
use tauri::{Context, Manager, Runtime};

/// Starts the desktop application and blocks until it exits.
///
/// # Errors
///
/// Returns an error if Tauri cannot create the window or the webview.
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let path = app.path().app_data_dir()?.join("mora.db");
            app.manage(Arc::new(Storage::new(path)));
            app.manage(chart_export::Exports::default());
            app.manage(file_import::Imports::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            chart_export::chart_export_write,
            chart_export::chart_export_cancel,
            chart_export::chart_export_show_folder,
            storage::storage_open,
            storage::storage_run,
            storage::storage_compare_rows,
            storage::storage_size,
            storage::storage_show_folder,
            file_import::file_import_start,
            file_import::file_import_cancel,
            file_import::file_import_look_at
        ])
        .run(context())
}

/// Configuration and capabilities. The macro can appear only once per binary, and tests need it too.
fn context<R: Runtime>() -> Context<R> {
    tauri::generate_context!()
}
