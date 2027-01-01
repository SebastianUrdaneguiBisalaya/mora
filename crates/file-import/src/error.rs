use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Why a file could not be imported. Nothing is stored in any of these cases.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// The file is larger than [`crate::MAX_BYTES`].
    #[error("the file is too large")]
    TooLarge,
    /// The table has more rows than [`crate::MAX_ROWS`].
    #[error("the table has too many rows")]
    TooManyRows,
    /// The table has more columns than [`crate::MAX_COLUMNS`].
    #[error("the table has too many columns")]
    TooManyColumns,
    /// There is no table, or it has no rows.
    #[error("there is no data")]
    Empty,
    /// The content does not match the format of the file.
    #[error("the file is damaged: {0}")]
    Damaged(String),
    /// A password is needed to open it.
    #[error("the file is protected with a password")]
    Protected,
    /// Mora does not read this kind of file.
    #[error("the format is not supported")]
    Unsupported,
    /// The requested sheet does not exist.
    #[error("the sheet does not exist")]
    SheetNotFound,
    /// Another program changed the file while it was being read.
    #[error("the file changed during the import")]
    Changed,
    /// The user cancelled.
    #[error("the import was cancelled")]
    Cancelled,
    /// The file could not be opened or read.
    #[error(transparent)]
    Io(#[from] std::io::Error),
    /// The rows could not be stored.
    #[error(transparent)]
    Storage(#[from] mora_storage::Error),
}

impl Error {
    /// Stable name of the error, for the interface to choose its message.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::TooLarge => "too-large",
            Self::TooManyRows => "too-many-rows",
            Self::TooManyColumns => "too-many-columns",
            Self::Empty => "empty",
            Self::Damaged(_) => "damaged",
            Self::Protected => "protected",
            Self::Unsupported => "unsupported",
            Self::SheetNotFound => "sheet-not-found",
            Self::Changed => "changed",
            Self::Cancelled => "cancelled",
            Self::Io(_) => "io",
            Self::Storage(error) => error.code(),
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
