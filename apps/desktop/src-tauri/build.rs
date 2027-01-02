//! Generates the Tauri build context.

use tauri_build::{AppManifest, Attributes};

fn main() {
    // Commands listed here are denied unless a capability allows them.
    let manifest = AppManifest::new().commands(&[
        "agent_server_start",
        "agent_server_check_port",
        "agent_server_stop",
        "agent_server_answer",
        "agent_server_renew_token",
        "chart_export_write",
        "chart_export_cancel",
        "chart_export_show_folder",
        "storage_open",
        "storage_run",
        "storage_compare_rows",
        "storage_size",
        "storage_show_folder",
        "file_import_start",
        "file_import_cancel",
        "file_import_look_at",
        "file_import_image",
        "map_catalog",
        "map_download",
        "map_read",
        "map_cancel",
        "typeface_read",
        "update_check",
        "update_download",
        "update_install",
    ]);
    if let Err(error) = tauri_build::try_build(Attributes::new().app_manifest(manifest)) {
        println!("cargo::error={error:#}");
    }
}
