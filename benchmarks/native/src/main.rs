//! Generates the data of the benchmarks and runs the native code they measure.
//!
//! `make bench` calls it. Each result is one line of JSON.

#![warn(missing_docs)]

mod generate;

use std::{
    env,
    error::Error,
    io::{BufRead, Write, stdin, stdout},
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
    time::Instant,
};

use mora_file_import::{Origin, Request, import};
use mora_storage::{Statement, Storage};
use serde::Deserialize;
use serde_json::json;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

/// Names the table of the imported rows. Every database has only one.
const ROWS_ID: &str = "00000000-0000-4000-8000-000000000000";

const USAGE: &str = "usage: generate <folder> | import <file> <database> | query <database>";

fn main() -> Result<()> {
    let arguments: Vec<_> = env::args().skip(1).collect();
    let arguments: Vec<_> = arguments.iter().map(String::as_str).collect();
    match arguments[..] {
        ["generate", folder] => generate::files(Path::new(folder)),
        ["import", file, database] => import_file(file.into(), database.into()),
        ["query", database] => answer_queries(database.into()),
        _ => Err(USAGE.into()),
    }
}

/// Imports a file as the app does.
fn import_file(file: PathBuf, database: PathBuf) -> Result<()> {
    let start = Instant::now();
    let storage = Storage::new(database);
    storage.open(&[])?;
    let request = Request {
        rows_id: ROWS_ID.to_owned(),
        origin: Origin::Path(file),
        sheet: None,
        day_first: true,
    };
    let imported = import(&storage, &request, &AtomicBool::new(false), &mut |_| {})?;
    let result = json!({
        "milliseconds": start.elapsed().as_secs_f64() * 1000.0,
        "rows": imported.row_count,
        "columns": imported.columns,
    });
    writeln!(stdout(), "{result}")?;
    Ok(())
}

#[derive(Deserialize)]
struct Query {
    statements: Vec<Statement>,
}

/// Runs the statements of each line it receives. The time includes turning the
/// rows into JSON values, as the app needs, but not sending them.
fn answer_queries(database: PathBuf) -> Result<()> {
    let storage = Storage::new(database);
    storage.open(&[])?;
    for line in stdin().lock().lines() {
        let query: Query = serde_json::from_str(&line?)?;
        let start = Instant::now();
        let results = storage.run(&query.statements)?;
        let milliseconds = start.elapsed().as_secs_f64() * 1000.0;
        let answer = json!({ "milliseconds": milliseconds, "results": results });
        writeln!(stdout(), "{answer}")?;
    }
    Ok(())
}
