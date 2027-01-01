//! Tables with the rows of imported files. Each import has its own.

use rusqlite::params_from_iter;

use crate::{Cell, Error, Result, Storage};

impl Storage {
    /// Creates the table `rows_<id>`, with columns `c0`, `c1` and so on.
    ///
    /// # Errors
    ///
    /// Fails if `id` is not a UUID, if the table exists or if the database is not open.
    pub fn create_rows(&self, id: &str, columns: usize) -> Result<()> {
        let table = table_name(id)?;
        let columns: Vec<_> = (0..columns).map(|index| format!("c{index}")).collect();
        self.execute(&format!("CREATE TABLE {table} ({})", columns.join(", ")))
    }

    /// Appends rows in one transaction. All must have the same number of cells.
    ///
    /// Large imports call it many times, so the database is free in between.
    ///
    /// # Errors
    ///
    /// Fails if the table does not exist or has other columns. Then none is added.
    pub fn insert_rows(&self, id: &str, rows: &[Vec<Cell>]) -> Result<()> {
        let table = table_name(id)?;
        let Some(first) = rows.first() else {
            return Ok(());
        };
        let marks = vec!["?"; first.len()].join(", ");
        let mut guard = self.lock();
        let connection = guard.as_mut().ok_or(Error::NotOpen)?;
        let transaction = connection.transaction()?;
        {
            let mut insert =
                transaction.prepare(&format!("INSERT INTO {table} VALUES ({marks})"))?;
            for row in rows {
                insert.execute(params_from_iter(row))?;
            }
        }
        transaction.commit()?;
        Ok(())
    }

    /// Deletes the table of an import, if it exists.
    ///
    /// # Errors
    ///
    /// Fails if `id` is not a UUID or the database is not open.
    pub fn drop_rows(&self, id: &str) -> Result<()> {
        let table = table_name(id)?;
        self.execute(&format!("DROP TABLE IF EXISTS {table}"))
    }

    pub(crate) fn execute(&self, sql: &str) -> Result<()> {
        let guard = self.lock();
        let connection = guard.as_ref().ok_or(Error::NotOpen)?;
        connection.execute_batch(sql)?;
        Ok(())
    }
}

/// A table name cannot be a parameter, so only the characters of a UUID are accepted.
pub fn table_name(id: &str) -> Result<String> {
    let digits: String = id.chars().filter(|&character| character != '-').collect();
    if digits.len() == 32 && digits.chars().all(|digit| digit.is_ascii_hexdigit()) {
        Ok(format!("rows_{}", digits.to_ascii_lowercase()))
    } else {
        Err(Error::InvalidId)
    }
}
