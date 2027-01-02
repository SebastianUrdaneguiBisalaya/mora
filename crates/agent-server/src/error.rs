use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Why the server is not available.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// Another program, or another copy of Mora, listens on the same port.
    #[error("the port is in use")]
    PortInUse,
    /// The key could not be read or stored, or the system refused the connection.
    #[error(transparent)]
    Io(#[from] std::io::Error),
    /// The system could not give random bytes for a new key.
    #[error("there are no random bytes")]
    Random,
}

impl Error {
    /// Stable name of the error, for the interface to choose its message.
    #[must_use]
    pub const fn code(&self) -> &'static str {
        match self {
            Self::PortInUse => "port-in-use",
            Self::Io(_) => "io",
            Self::Random => "random",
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
