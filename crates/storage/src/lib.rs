//! Local SQLite database of Mora.
//!
//! It only opens the file, applies migrations, runs statements and adds the SQL
//! functions `SQLite` lacks. The schema and every query live in `packages/database`.
//!
//! Calls block the current thread, so async code must run them on a blocking one.

#![warn(missing_docs)]

mod changes;
mod error;
mod functions;
mod rows;

use std::{
    fs,
    io::ErrorKind,
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use rusqlite::{
    Connection, TransactionBehavior,
    limits::Limit,
    params_from_iter,
    types::{Value as SqlValue, ValueRef},
};
use serde::Deserialize;
use serde_json::{Map, Value};

pub use changes::Changes;
pub use error::Error;
pub use rusqlite::types::Value as Cell;

/// Result of a storage operation.
pub type Result<T> = std::result::Result<T, Error>;

/// A row, by column name.
pub type Row = Map<String, Value>;

/// One SQL statement with its positional parameters.
#[derive(Debug, Deserialize)]
pub struct Statement {
    /// SQL text, with `?` in place of each parameter.
    pub sql: String,
    /// Values for the parameters, in order.
    #[serde(default)]
    pub params: Vec<Value>,
}

/// The database file. It uses a single connection, so operations never overlap.
pub struct Storage {
    path: PathBuf,
    connection: Mutex<Option<Connection>>,
}

impl Storage {
    /// Points to a database file without touching it.
    #[must_use]
    pub const fn new(path: PathBuf) -> Self {
        Self {
            path,
            connection: Mutex::new(None),
        }
    }

    /// Opens the database, creating it if needed, and applies the missing migrations.
    ///
    /// `migrations` holds every migration since the first release, in order.
    /// They are applied all or none. Opening it again only applies what is missing.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be opened, if it is newer than `migrations`, or
    /// if a migration fails. In every case the stored data does not change.
    pub fn open(&self, migrations: &[String]) -> Result<()> {
        let mut guard = self.lock();
        let mut connection = match guard.take() {
            Some(connection) => connection,
            None => self.connect()?,
        };
        migrate(&mut connection, migrations)?;
        *guard = Some(connection);
        Ok(())
    }

    /// Runs the statements in one transaction and returns the rows of each one.
    ///
    /// # Errors
    ///
    /// Fails if the database is not open or any statement fails. Then none applies.
    pub fn run(&self, statements: &[Statement]) -> Result<Vec<Vec<Row>>> {
        let mut guard = self.lock();
        let connection = guard.as_mut().ok_or(Error::NotOpen)?;
        let transaction = connection.transaction()?;
        let results = statements
            .iter()
            .map(|statement| run_statement(&transaction, statement))
            .collect::<Result<_>>()?;
        transaction.commit()?;
        Ok(results)
    }

    /// Bytes the database takes on disk, with the auxiliary files of SQLite.
    ///
    /// # Errors
    ///
    /// Fails if the files exist but cannot be read.
    pub fn size(&self) -> Result<u64> {
        ["", "-wal", "-shm"]
            .into_iter()
            .map(|suffix| {
                let mut file = self.path.clone().into_os_string();
                file.push(suffix);
                match fs::metadata(file) {
                    Ok(metadata) => Ok(metadata.len()),
                    // SQLite creates the auxiliary files only when it needs them.
                    Err(error) if error.kind() == ErrorKind::NotFound => Ok(0),
                    Err(error) => Err(error.into()),
                }
            })
            .sum()
    }

    /// Shows the folder of the database in the file manager.
    ///
    /// # Errors
    ///
    /// Fails if the system cannot open it.
    pub fn show_folder(&self) -> Result<()> {
        if let Some(folder) = self.path.parent() {
            open::that_detached(folder)?;
        }
        Ok(())
    }

    fn connect(&self) -> Result<Connection> {
        if let Some(folder) = self.path.parent() {
            fs::create_dir_all(folder)?;
        }
        let connection = Connection::open(&self.path)?;
        connection.busy_timeout(Duration::from_secs(5))?;
        // The SQL comes from the webview: without this it could write other files.
        connection.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0)?;
        functions::register(&connection)?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.pragma_update(None, "synchronous", "NORMAL")?;
        Ok(connection)
    }

    /// A panic cannot leave the connection halfway: its transaction is rolled back.
    fn lock(&self) -> MutexGuard<'_, Option<Connection>> {
        self.connection
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }
}

/// Follows the procedure SQLite recommends to change tables that others reference:
/// <https://www.sqlite.org/lang_altertable.html#otheralter>
fn migrate(connection: &mut Connection, migrations: &[String]) -> Result<()> {
    connection.pragma_update(None, "foreign_keys", false)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let found: i64 = transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
    let supported = migrations.len();
    let Some(missing) = usize::try_from(found)
        .ok()
        .and_then(|applied| migrations.get(applied..))
    else {
        return Err(Error::NewerVersion { found, supported });
    };
    if !missing.is_empty() {
        for migration in missing {
            transaction.execute_batch(migration)?;
        }
        if transaction
            .prepare("PRAGMA foreign_key_check")?
            .exists([])?
        {
            return Err(Error::BrokenReferences);
        }
        transaction.pragma_update(None, "user_version", supported as i64)?;
    }
    transaction.commit()?;
    connection.pragma_update(None, "foreign_keys", true)?;
    Ok(())
}

fn run_statement(connection: &Connection, statement: &Statement) -> Result<Vec<Row>> {
    let params = statement
        .params
        .iter()
        .map(to_sql)
        .collect::<Result<Vec<_>>>()?;
    let mut prepared = connection.prepare_cached(&statement.sql)?;
    let names: Vec<String> = prepared.column_names().map(str::to_owned).collect();
    let mut rows = prepared.query(params_from_iter(params))?;
    let mut result = Vec::new();
    while let Some(row) = rows.next()? {
        let mut values = Row::new();
        for (index, name) in names.iter().enumerate() {
            values.insert(name.clone(), to_json(row.get_ref(index)?)?);
        }
        result.push(values);
    }
    Ok(result)
}

fn to_sql(value: &Value) -> Result<SqlValue> {
    Ok(match value {
        Value::Null => SqlValue::Null,
        Value::Bool(value) => SqlValue::Integer((*value).into()),
        Value::Number(value) => match (value.as_i64(), value.as_f64()) {
            (Some(value), _) => SqlValue::Integer(value),
            (None, Some(value)) => SqlValue::Real(value),
            (None, None) => return Err(Error::UnsupportedValue("number")),
        },
        Value::String(value) => SqlValue::Text(value.clone()),
        Value::Array(_) | Value::Object(_) => {
            return Err(Error::UnsupportedValue("array or object"));
        }
    })
}

fn to_json(value: ValueRef<'_>) -> Result<Value> {
    Ok(match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(value) => value.into(),
        ValueRef::Real(value) => value.into(),
        ValueRef::Text(value) => String::from_utf8_lossy(value).into_owned().into(),
        ValueRef::Blob(_) => return Err(Error::UnsupportedValue("blob")),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use tempfile::TempDir;

    use super::*;

    const TABLES: &str = "CREATE TABLE parent (id INTEGER PRIMARY KEY) STRICT;
        CREATE TABLE child (parent_id INTEGER NOT NULL REFERENCES parent (id)) STRICT;";

    fn storage(folder: &TempDir) -> Storage {
        Storage::new(folder.path().join("data").join("mora.db"))
    }

    fn migrations(sql: &[&str]) -> Vec<String> {
        sql.iter().map(ToString::to_string).collect()
    }

    fn statement(sql: &str, params: Vec<Value>) -> Statement {
        Statement {
            sql: sql.to_owned(),
            params,
        }
    }

    fn count(storage: &Storage, table: &str) -> Value {
        let sql = format!("SELECT count(*) AS total FROM {table}");
        storage.run(&[statement(&sql, vec![])]).unwrap()[0][0]["total"].clone()
    }

    #[test]
    fn data_survives_reopening() {
        let folder = TempDir::new().unwrap();
        let first = storage(&folder);
        first.open(&migrations(&[TABLES])).unwrap();
        first
            .run(&[statement("INSERT INTO parent VALUES (?)", vec![json!(7)])])
            .unwrap();
        drop(first);

        let second = storage(&folder);
        second.open(&migrations(&[TABLES])).unwrap();
        let rows = second
            .run(&[statement("SELECT id FROM parent", vec![])])
            .unwrap();
        assert_eq!(json!(rows), json!([[{ "id": 7 }]]));
    }

    #[test]
    fn a_failed_migration_changes_nothing() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        storage.open(&migrations(&[TABLES])).unwrap();
        storage
            .run(&[statement("INSERT INTO parent VALUES (1)", vec![])])
            .unwrap();

        let broken = migrations(&[TABLES, "DELETE FROM parent;", "NOT SQL;"]);
        assert!(matches!(storage.open(&broken), Err(Error::Sqlite(_))));
        let orphan = migrations(&[TABLES, "INSERT INTO child VALUES (99);"]);
        assert!(matches!(
            storage.open(&orphan),
            Err(Error::BrokenReferences)
        ));

        storage.open(&migrations(&[TABLES])).unwrap();
        assert_eq!(count(&storage, "parent"), json!(1));
        assert_eq!(count(&storage, "child"), json!(0));
    }

    #[test]
    fn refuses_a_database_from_a_later_release() {
        let folder = TempDir::new().unwrap();
        storage(&folder)
            .open(&migrations(&[TABLES, "SELECT 1;"]))
            .unwrap();
        assert!(matches!(
            storage(&folder).open(&migrations(&[TABLES])),
            Err(Error::NewerVersion {
                found: 2,
                supported: 1
            })
        ));
    }

    #[test]
    fn statements_apply_all_or_none() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        assert!(matches!(storage.run(&[]), Err(Error::NotOpen)));
        storage.open(&migrations(&[TABLES])).unwrap();
        let result = storage.run(&[
            statement("INSERT INTO parent VALUES (1)", vec![]),
            statement("INSERT INTO child VALUES (99)", vec![]),
        ]);
        assert!(matches!(result, Err(Error::Sqlite(_))));
        assert_eq!(count(&storage, "parent"), json!(0));
    }

    #[test]
    fn sql_cannot_reach_other_files() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        storage.open(&migrations(&[TABLES])).unwrap();
        let other = folder.path().join("other.db");
        let path = other.to_string_lossy();
        // `run` is already inside a transaction, where neither is allowed, so
        // leave it first as a hostile statement would.
        for sql in [
            format!("ATTACH '{path}' AS other"),
            format!("VACUUM INTO '{path}'"),
        ] {
            let guard = storage.lock();
            let connection = guard.as_ref().unwrap();
            assert!(connection.execute_batch(&sql).is_err(), "{sql}");
        }
        assert!(!other.exists());
    }

    #[test]
    fn size_includes_what_is_not_yet_in_the_main_file() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        assert_eq!(storage.size().unwrap(), 0);
        storage.open(&migrations(&[TABLES])).unwrap();
        let main_file = fs::metadata(&storage.path).unwrap().len();
        assert!(storage.size().unwrap() > main_file);
    }

    #[test]
    fn statements_can_use_the_added_functions() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        storage.open(&[]).unwrap();
        let sql = "SELECT median(value) AS middle, sort_key('Ñ') AS key FROM json_each(?)";
        let rows = storage
            .run(&[statement(sql, vec![json!("[1, 2]")])])
            .unwrap();
        assert_eq!(json!(rows), json!([[{ "middle": 1.5, "key": "n~" }]]));
    }

    #[test]
    fn values_keep_their_type() {
        let folder = TempDir::new().unwrap();
        let storage = storage(&folder);
        storage.open(&[]).unwrap();
        let params = vec![json!(null), json!(3), json!(1.5), json!("año"), json!(true)];
        let rows = storage
            .run(&[statement(
                "SELECT ? AS a, ? AS b, ? AS c, ? AS d, ? AS e",
                params,
            )])
            .unwrap();
        assert_eq!(
            json!(rows),
            json!([[{ "a": null, "b": 3, "c": 1.5, "d": "año", "e": 1 }]])
        );
    }
}
