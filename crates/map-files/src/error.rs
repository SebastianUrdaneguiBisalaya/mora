use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Shorthand for the results of this crate.
pub type Result<T> = std::result::Result<T, Error>;

/// Why there is no map.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// The server did not answer, or not with a map.
    #[error("the server failed: {0}")]
    Network(String),
    /// The address is not from the source of the maps.
    #[error("the address is not allowed")]
    NotAllowed,
    /// It weighs more than `MAX_SIZE`.
    #[error("the map is too large")]
    TooLarge,
    /// The user stopped it.
    #[error("it was cancelled")]
    Cancelled,
    /// The file could not be read.
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

impl From<reqwest::Error> for Error {
    fn from(error: reqwest::Error) -> Self {
        Self::Network(error.to_string())
    }
}

impl Error {
    /// Stable name of the error, for the interface to choose its message.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::Network(_) => "network",
            Self::NotAllowed => "not-allowed",
            Self::TooLarge => "too-large",
            Self::Cancelled => "cancelled",
            Self::Io(_) => "io",
        }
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
