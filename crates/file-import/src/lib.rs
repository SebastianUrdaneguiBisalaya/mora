//! Reads CSV, Excel and JSON files and pasted tables into the database of Mora.
//!
//! A file is read twice, and never held whole in memory. The first time finds
//! the header, the types and any error, so nothing is stored if it fails. The
//! second converts the rows and stores them in batches.
//!
//! It also reads the images that an agent was pointed to.
//!
//! Calls block the current thread, so async code must run them on a blocking one.

#![warn(missing_docs)]

mod analysis;
mod error;
mod image;
mod source;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant, UNIX_EPOCH},
};

use analysis::{Analysis, Table};
use mora_storage::Storage;
use serde::{Deserialize, Serialize};
use source::Source;

pub use analysis::{Column, ColumnType};
pub use error::Error;
pub use image::{MAX_IMAGE_BYTES, read_image};
pub use source::FileFormat;

/// Result of an import.
pub type Result<T> = std::result::Result<T, Error>;

/// Largest file that can be imported: 200 MB.
pub const MAX_BYTES: u64 = 200_000_000;
/// Most rows a table can have.
pub const MAX_ROWS: usize = 1_000_000;
/// Most columns a table can have. `SQLite` does not accept more.
pub const MAX_COLUMNS: usize = 2_000;

/// Rows stored at once. In between, the rest of the app can use the database.
const BATCH: usize = 5_000;
/// Time between two reports of progress.
const REPORT_EVERY: Duration = Duration::from_millis(80);

/// What to import and where to store it.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    /// UUID that names the new table of rows.
    pub rows_id: String,
    /// A file or a pasted table.
    pub origin: Origin,
    /// Sheet to read. Without it, the first one with data.
    pub sheet: Option<String>,
    /// How to read dates like 3/4/2025 when nothing else tells.
    pub day_first: bool,
}

/// Where the data comes from.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    /// Path of a file.
    Path(PathBuf),
    /// Table copied from another program.
    Text(String),
}

/// How much is done.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Progress {
    /// Part of the work done, from 0 to 1.
    pub done: f64,
    /// Rows already stored.
    pub rows: usize,
    /// Rows of the table. Unknown until the file was read once.
    pub total: Option<usize>,
}

/// An imported table.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    /// Its columns, in order.
    pub columns: Vec<Column>,
    /// Rows, without the header.
    pub row_count: usize,
    /// The file it came from, unless it was pasted.
    pub file: Option<ImportedFile>,
}

/// State of a file when it was imported, to notice later that it changed.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFile {
    /// Kind of file.
    pub format: FileFormat,
    /// Size in bytes.
    pub size_in_bytes: u64,
    /// Last change, in milliseconds since 1970.
    pub modified_at: u64,
    /// Sheet that was read, only in Excel.
    pub sheet: Option<String>,
    /// Every visible sheet, only in Excel.
    pub sheets: Vec<String>,
}

/// Imports a table and reports its progress. `cancelled` stops it at any moment.
///
/// # Errors
///
/// Fails if the file cannot be read, has no data or exceeds a limit, if it was
/// cancelled, or if the database fails. In every case nothing stays stored.
pub fn import(
    storage: &Storage,
    request: &Request,
    cancelled: &AtomicBool,
    on_progress: &mut dyn FnMut(Progress),
) -> Result<Imported> {
    let (mut source, before) = match &request.origin {
        Origin::Path(path) => {
            let state = file_state(path)?;
            if state.0 > MAX_BYTES {
                return Err(Error::TooLarge);
            }
            (Source::open(path)?, Some((path, state)))
        }
        Origin::Text(text) if text.len() as u64 > MAX_BYTES => return Err(Error::TooLarge),
        Origin::Text(text) => (Source::pasted(text.clone())?, None),
    };
    if let (Source::Excel(excel), Some(sheet)) = (&mut source, &request.sheet) {
        excel.select(sheet)?;
    }
    let mut reporter = Reporter {
        cancelled,
        on_progress,
        last: None,
    };

    let table = loop {
        let result = analyze(&mut source, request.day_first, &mut reporter);
        if let (Err(Error::Empty), Source::Excel(excel), None) =
            (&result, &mut source, &request.sheet)
            && excel.select_next()
        {
            continue;
        }
        break result?;
    };

    let stored = store(
        storage,
        &request.rows_id,
        &mut source,
        &table,
        &mut reporter,
    )
    .and_then(|()| match before {
        Some((path, state)) if file_state(path)? != state => Err(Error::Changed),
        _ => Ok(()),
    });
    if let Err(error) = stored {
        // The first error is the one that matters. What is left, if this
        // fails too, is removed when the app opens.
        drop(storage.drop_rows(&request.rows_id));
        return Err(error);
    }

    let file = match before {
        Some((path, (size_in_bytes, modified_at))) => {
            let (sheet, sheets) = match &source {
                Source::Excel(excel) => (Some(excel.sheet().to_owned()), excel.sheets().to_vec()),
                _ => (None, Vec::new()),
            };
            Some(ImportedFile {
                format: FileFormat::of(path)?,
                size_in_bytes,
                modified_at,
                sheet,
                sheets,
            })
        }
        None => None,
    };
    Ok(Imported {
        columns: table.columns,
        row_count: table.rows,
        file,
    })
}

fn analyze(source: &mut Source, day_first: bool, reporter: &mut Reporter<'_>) -> Result<Table> {
    let mut analysis = Analysis::new(source.hints(day_first), source.has_names());
    source.read(&mut |row, done| {
        reporter.report(done / 2.0, 0, None)?;
        analysis.add(row)
    })?;
    analysis.finish(source.names())
}

fn store(
    storage: &Storage,
    id: &str,
    source: &mut Source,
    table: &Table,
    reporter: &mut Reporter<'_>,
) -> Result<()> {
    storage.create_rows(id, table.columns.len())?;
    let mut batch = Vec::with_capacity(BATCH);
    let (mut seen, mut stored) = (0, 0);
    source.read(&mut |row, done| {
        seen += 1;
        if seen > table.skip {
            batch.push(table.convert(row)?);
        }
        if batch.len() == BATCH {
            storage.insert_rows(id, &batch)?;
            stored += batch.len();
            batch.clear();
        }
        reporter.report(0.5 + done / 2.0, stored, Some(table.rows))
    })?;
    storage.insert_rows(id, &batch)?;
    stored += batch.len();
    if stored != table.rows {
        return Err(Error::Changed);
    }
    Ok(())
}

/// A file as it is now, to compare it with what was imported.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileState {
    /// Size in bytes.
    pub size_in_bytes: u64,
    /// Last change, in milliseconds since 1970.
    pub modified_at: u64,
}

/// Looks at a file without reading it. `None` if it is not there or cannot be opened.
#[must_use]
pub fn look_at(path: &Path) -> Option<FileState> {
    let (size_in_bytes, modified_at) = file_state(path).ok()?;
    Some(FileState {
        size_in_bytes,
        modified_at,
    })
}

/// Size and last change in milliseconds.
fn file_state(path: &Path) -> Result<(u64, u64)> {
    let metadata = fs::metadata(path)?;
    let modified = metadata
        .modified()?
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    Ok((
        metadata.len(),
        u64::try_from(modified.as_millis()).unwrap_or(u64::MAX),
    ))
}

struct Reporter<'a> {
    cancelled: &'a AtomicBool,
    on_progress: &'a mut dyn FnMut(Progress),
    last: Option<Instant>,
}

impl Reporter<'_> {
    fn report(&mut self, done: f64, rows: usize, total: Option<usize>) -> Result<()> {
        if self.cancelled.load(Ordering::Relaxed) {
            return Err(Error::Cancelled);
        }
        if self.last.is_none_or(|last| last.elapsed() >= REPORT_EVERY) {
            self.last = Some(Instant::now());
            (self.on_progress)(Progress { done, rows, total });
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
