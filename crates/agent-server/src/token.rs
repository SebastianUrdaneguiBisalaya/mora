//! The key that agents must send. It lives in a file of its own, and not in the
//! database, so a copy of the database does not carry it.

use std::{
    fmt::Write as _,
    fs,
    io::{ErrorKind, Write as _},
    path::Path,
};

use subtle::ConstantTimeEq;

use crate::{Error, Result};

const PREFIX: &str = "mora_";
/// 256 bits, which cannot be guessed.
const BYTES: usize = 32;

/// Reads the key, or creates it the first time or if the file was damaged.
pub fn load(path: &Path) -> Result<String> {
    match fs::read_to_string(path) {
        Ok(text) if is_valid(text.trim()) => Ok(text.trim().to_owned()),
        Ok(_) => create(path),
        Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::InvalidData) => {
            create(path)
        }
        Err(error) => Err(error.into()),
    }
}

/// Replaces the key with a new one. The file is replaced whole or not at all.
pub fn create(path: &Path) -> Result<String> {
    let mut bytes = [0; BYTES];
    getrandom::fill(&mut bytes).map_err(|_| Error::Random)?;
    let mut token = PREFIX.to_owned();
    for byte in bytes {
        // Writing to a `String` cannot fail.
        let _ = write!(token, "{byte:02x}");
    }
    let folder = path
        .parent()
        .ok_or_else(|| std::io::Error::from(ErrorKind::InvalidInput))?;
    fs::create_dir_all(folder)?;
    // Only the user can read it on macOS. On Windows, the folder already ensures it.
    let mut file = tempfile::NamedTempFile::new_in(folder)?;
    file.write_all(token.as_bytes())?;
    file.as_file().sync_all()?;
    file.persist(path).map_err(|error| error.error)?;
    Ok(token)
}

/// Compares without revealing, by how long it takes, how much of it is right.
pub fn matches(sent: &str, token: &str) -> bool {
    sent.as_bytes().ct_eq(token.as_bytes()).into()
}

fn is_valid(token: &str) -> bool {
    token.strip_prefix(PREFIX).is_some_and(|key| {
        key.len() == BYTES * 2 && key.bytes().all(|byte| byte.is_ascii_hexdigit())
    })
}
