use allsorts::error::{ParseError, ReadWriteError};
use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Shorthand for the results of this crate.
pub type Result<T> = std::result::Result<T, Error>;

/// Why a file cannot be used as a typeface.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// It is not OTF, TTF, WOFF or WOFF2.
    #[error("the file is not a font")]
    Unsupported,
    /// It says it is a font, but it cannot be read.
    #[error("the font is damaged: {0}")]
    Damaged(String),
    /// A variable font of a kind that the exported files cannot have.
    #[error("the variable font is not supported")]
    Variable,
    /// It weighs more than `MAX_SIZE`.
    #[error("the font is too large")]
    TooLarge,
    /// The file could not be read.
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl Error {
    pub(crate) fn damaged(reason: impl std::fmt::Display) -> Self {
        Self::Damaged(reason.to_string())
    }

    /// Stable name of the error, for the interface to choose its message.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::Unsupported => "unsupported",
            Self::Damaged(_) => "damaged",
            Self::Variable => "variable",
            Self::TooLarge => "too-large",
            Self::Io(_) => "io",
        }
    }
}

impl From<ParseError> for Error {
    fn from(error: ParseError) -> Self {
        Self::damaged(error)
    }
}

impl From<ReadWriteError> for Error {
    fn from(error: ReadWriteError) -> Self {
        Self::damaged(error)
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let mut state = serializer.serialize_struct("Error", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}
