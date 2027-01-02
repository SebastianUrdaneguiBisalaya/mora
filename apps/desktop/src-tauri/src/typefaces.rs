//! Commands that connect the interface with the `mora-typefaces` crate.

use std::path::PathBuf;

use mora_typefaces::{Error, Result, Typeface, read};
use tauri::async_runtime::spawn_blocking;

/// Reads a typeface of the user. A variable one comes as several weights.
#[tauri::command]
pub async fn typeface_read(path: PathBuf) -> Result<Vec<Typeface>> {
    spawn_blocking(move || read(&path))
        .await
        .unwrap_or_else(|error| Err(Error::Damaged(error.to_string())))
}
