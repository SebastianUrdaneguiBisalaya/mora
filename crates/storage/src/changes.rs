//! Compares the rows of a file with those it had when it was imported.

use std::{
    collections::HashMap,
    hash::{DefaultHasher, Hash, Hasher},
};

use rusqlite::types::ValueRef;
use serde::Serialize;

use crate::{Error, Result, Storage, rows::table_name};

/// Rows read at once. In between, the rest of the app can use the database.
const BATCH: usize = 5_000;

/// How many rows are different between two tables.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Changes {
    /// Rows only the new table has.
    pub added: usize,
    /// Rows only the old table had.
    pub removed: usize,
}

impl Storage {
    /// Finds the rows that were added to a table and removed from it, and copies
    /// them to two new ones. An edited row is one of each. The order does not matter.
    ///
    /// `columns` pairs the position of each column before and after. Those that
    /// are only in one table are not compared.
    ///
    /// # Errors
    ///
    /// Fails if an identifier is not a UUID, if `before` or `after` do not exist
    /// or if `added` or `removed` do.
    pub fn compare_rows(
        &self,
        before: &str,
        after: &str,
        columns: &[(usize, usize)],
        added: &str,
        removed: &str,
    ) -> Result<Changes> {
        let (before, after) = (table_name(before)?, table_name(after)?);
        let (added, removed) = (table_name(added)?, table_name(removed)?);
        self.execute(&format!(
            "CREATE TABLE {added} AS SELECT * FROM {after} LIMIT 0;
            CREATE TABLE {removed} AS SELECT * FROM {before} LIMIT 0"
        ))?;
        let old: Vec<_> = columns.iter().map(|&(old, _)| old).collect();
        let new: Vec<_> = columns.iter().map(|&(_, new)| new).collect();

        // Repeated rows count: two equal sales are two sales.
        let mut left: HashMap<u64, usize> = HashMap::new();
        self.copy_rows(&before, &old, None, |row| {
            *left.entry(row).or_default() += 1;
            false
        })?;
        let mut take = |row: u64| match left.get_mut(&row) {
            Some(count) if *count > 0 => {
                *count -= 1;
                true
            }
            _ => false,
        };
        let added = self.copy_rows(&after, &new, Some(&added), |row| !take(row))?;
        let removed = self.copy_rows(&before, &old, Some(&removed), take)?;
        Ok(Changes { added, removed })
    }

    /// Reads a table and copies to another the rows that are `wanted`, by their hash.
    fn copy_rows(
        &self,
        from: &str,
        columns: &[usize],
        to: Option<&str>,
        mut wanted: impl FnMut(u64) -> bool,
    ) -> Result<usize> {
        let names: String = columns.iter().map(|index| format!(", c{index}")).collect();
        let select =
            format!("SELECT rowid{names} FROM {from} WHERE rowid > ? ORDER BY rowid LIMIT {BATCH}");
        let (mut last, mut copied) = (0_i64, 0);
        loop {
            let mut guard = self.lock();
            let connection = guard.as_mut().ok_or(Error::NotOpen)?;
            let transaction = connection.transaction()?;
            let (mut read, mut found) = (0, Vec::new());
            {
                let mut statement = transaction.prepare_cached(&select)?;
                let mut rows = statement.query([last])?;
                while let Some(row) = rows.next()? {
                    read += 1;
                    last = row.get(0)?;
                    let mut hasher = DefaultHasher::new();
                    for index in 1..=columns.len() {
                        hash_cell(row.get_ref(index)?, &mut hasher);
                    }
                    if wanted(hasher.finish()) {
                        found.push(last);
                    }
                }
            }
            if let Some(to) = to {
                let mut insert = transaction.prepare_cached(&format!(
                    "INSERT INTO {to} SELECT * FROM {from} WHERE rowid = ?"
                ))?;
                for id in &found {
                    insert.execute([id])?;
                }
                copied += found.len();
            }
            transaction.commit()?;
            if read < BATCH {
                return Ok(copied);
            }
        }
    }
}

/// A number and the same number as text are equal: the type of a column can
/// change from one import to the next.
fn hash_cell(cell: ValueRef<'_>, hasher: &mut DefaultHasher) {
    match cell {
        ValueRef::Integer(number) => number.to_string().hash(hasher),
        ValueRef::Real(number) => number.to_string().hash(hasher),
        ValueRef::Text(text) => String::from_utf8_lossy(text).hash(hasher),
        ValueRef::Null | ValueRef::Blob(_) => "".hash(hasher),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use tempfile::TempDir;

    use super::*;
    use crate::{Cell, Statement};

    const IDS: [&str; 4] = [
        "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c11",
        "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c12",
        "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c13",
        "6f1c1a52-6f0e-4d0e-9d3c-2f8f6a3b1c14",
    ];

    fn text(text: &str) -> Cell {
        Cell::Text(text.to_owned())
    }

    #[test]
    fn finds_added_and_removed_rows() {
        let [before, after, added, removed] = IDS;
        let folder = TempDir::new().unwrap();
        let storage = Storage::new(folder.path().join("mora.db"));
        storage.open(&[]).unwrap();
        storage.create_rows(before, 2).unwrap();
        storage.create_rows(after, 3).unwrap();
        // More than a batch, so several are read.
        let mut old: Vec<_> = (0..6_000)
            .map(|index| vec![text("Lima"), Cell::Real(f64::from(index))])
            .collect();
        old.push(vec![text("Cusco"), Cell::Real(1.0)]);
        // The columns changed places, one is new, and the numbers are text.
        let mut new: Vec<_> = (0..6_000)
            .rev()
            .map(|index| vec![text(&index.to_string()), text("Lima"), Cell::Null])
            .collect();
        new.push(vec![text("7"), text("Lima"), Cell::Null]);
        new.push(vec![text("2"), text("Cusco"), Cell::Null]);
        storage.insert_rows(before, &old).unwrap();
        storage.insert_rows(after, &new).unwrap();

        let changes = storage
            .compare_rows(before, after, &[(0, 1), (1, 0)], added, removed)
            .unwrap();
        assert_eq!(
            changes,
            Changes {
                added: 2,
                removed: 1
            }
        );
        let rows = |id: &str| {
            let sql = format!("SELECT c0, c1 FROM {}", table_name(id).unwrap());
            json!(
                storage
                    .run(&[Statement {
                        sql,
                        params: vec![]
                    }])
                    .unwrap()
            )
        };
        assert_eq!(
            rows(added),
            json!([[{ "c0": "7", "c1": "Lima" }, { "c0": "2", "c1": "Cusco" }]])
        );
        assert_eq!(rows(removed), json!([[{ "c0": "Cusco", "c1": 1.0 }]]));
    }
}
