//! Tauri shell of Mora. It only wires the crates in `crates/` to Tauri commands.

#![warn(missing_docs)]

mod agent_server;
mod chart_export;
mod file_import;
mod map_files;
mod storage;
mod typefaces;
mod updates;

use std::sync::Arc;

use mora_agent_server::AgentServer;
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
            let folder = app.path().app_data_dir()?;
            app.manage(Arc::new(Storage::new(folder.join("mora.db"))));
            app.manage(AgentServer::new(folder.join("agent-key")));
            app.manage(chart_export::Exports::default());
            app.manage(file_import::Imports::default());
            app.manage(map_files::MapJobs::default());
            app.manage(updates::Updates::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            agent_server::agent_server_start,
            agent_server::agent_server_check_port,
            agent_server::agent_server_stop,
            agent_server::agent_server_answer,
            agent_server::agent_server_renew_token,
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
            file_import::file_import_look_at,
            file_import::file_import_image,
            map_files::map_catalog,
            map_files::map_download,
            map_files::map_read,
            map_files::map_cancel,
            typefaces::typeface_read,
            updates::update_check,
            updates::update_download,
            updates::update_install
        ])
        .run(context())
}

/// Configuration and capabilities. The macro can appear only once per binary, and tests need it too.
fn context<R: Runtime>() -> Context<R> {
    tauri::generate_context!()
}
