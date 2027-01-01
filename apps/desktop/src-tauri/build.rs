//! Generates the Tauri build context.

use tauri_build::{AppManifest, Attributes};

fn main() {
    // Commands listed here are denied unless a capability allows them.
    let manifest = AppManifest::new().commands(&[
        "storage_open",
        "storage_run",
        "storage_size",
        "storage_show_folder",
        "file_import_start",
        "file_import_cancel",
    ]);
    if let Err(error) = tauri_build::try_build(Attributes::new().app_manifest(manifest)) {
        println!("cargo::error={error:#}");
    }
}
