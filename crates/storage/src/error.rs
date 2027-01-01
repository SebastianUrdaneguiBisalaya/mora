use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Why a storage operation failed.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// The database has not been opened yet.
    #[error("the database is not open")]
    NotOpen,
    /// A later release of Mora wrote the database.
    #[error("the database is at version {found}, newer than {supported}")]
    NewerVersion {
        /// Version of the file.
        found: i64,
        /// Latest version this release knows.
        supported: usize,
    },
    /// A migration left rows that point to nothing. It was undone.
    #[error("a migration broke the references between tables")]
    BrokenReferences,
    /// A parameter or a result has a type JSON cannot carry.
    #[error("unsupported value: {0}")]
    UnsupportedValue(&'static str),
    /// The name of a table of rows is not a UUID.
    #[error("invalid identifier")]
    InvalidId,
    /// The folder or the files of the database could not be used.
    #[error(transparent)]
    Io(#[from] std::io::Error),
    /// SQLite rejected the operation.
    #[error(transparent)]
    Sqlite(#[from] rusqlite::Error),
}

impl Error {
    /// Stable name of the error, for the interface to choose its message.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::NotOpen => "not-open",
            Self::NewerVersion { .. } => "newer-version",
            Self::BrokenReferences => "broken-references",
            Self::UnsupportedValue(_) => "unsupported-value",
            Self::InvalidId => "invalid-id",
            Self::Io(_) => "io",
            Self::Sqlite(_) => "sqlite",
        }
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut state = serializer.serialize_struct("Error", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}
