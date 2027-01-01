//! Tauri shell of Mora: a thin native layer. Logic lives in the TypeScript packages.

#![warn(missing_docs)]

/// Starts the desktop application and blocks until it exits.
///
/// # Errors
///
/// Returns an error if Tauri cannot create the window or the webview.
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .run(tauri::generate_context!())
}
