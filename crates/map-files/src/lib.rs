//! Brings the bytes of a map: from the only server that Mora downloads from, or
//! from a file of the user. What they mean is decided in `packages/maps`.

#![warn(missing_docs)]

mod error;

use std::{fs::File, io::Read, path::Path, time::Duration};

use reqwest::{Client, Url, redirect::Policy};
use serde::Serialize;

pub use error::{Error, Result};

/// The only server of the maps.
const HOST: &str = "www.geoboundaries.org";
/// The list of every map with an open license.
const CATALOG: &str = "https://www.geoboundaries.org/api/current/gbOpen/ALL/ALL/";
/// Largest map that is read. The heaviest useful ones are under 40 MB.
pub const MAX_SIZE: u64 = 60_000_000;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Without a byte in this time, the connection is lost.
const READ_TIMEOUT: Duration = Duration::from_secs(30);
const CHUNK: usize = 256 * 1024;

/// How much was read, in bytes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Progress {
    /// Bytes read so far.
    pub received: u64,
    /// Bytes of the whole file, if they are known.
    pub total: Option<u64>,
}

/// Downloads the list of maps.
///
/// # Errors
///
/// Fails if the server does not answer or answers something else.
pub async fn catalog() -> Result<Vec<u8>> {
    let url = CATALOG
        .parse()
        .map_err(|_| Error::Network("the address is not valid".to_owned()))?;
    fetch(url, MAX_SIZE, |_| ()).await
}

/// Downloads a map. Drop the future to stop it.
///
/// # Errors
///
/// Fails if the address is not from the source of the maps, if the server does
/// not answer, or if the map is too large.
pub async fn download(address: &str, on_progress: impl FnMut(Progress) + Send) -> Result<Vec<u8>> {
    fetch(allowed(address)?, MAX_SIZE, on_progress).await
}

/// Reads a file of the user.
///
/// # Errors
///
/// Fails if the file cannot be read or is too large.
pub fn read(path: &Path, mut on_progress: impl FnMut(Progress)) -> Result<Vec<u8>> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    if size > MAX_SIZE {
        return Err(Error::TooLarge);
    }
    let mut content = Vec::new();
    let mut chunk = vec![0; CHUNK];
    loop {
        let length = file.read(&mut chunk)?;
        if length == 0 {
            return Ok(content);
        }
        content.extend_from_slice(&chunk[..length]);
        // It may have grown since it was measured.
        if content.len() as u64 > MAX_SIZE {
            return Err(Error::TooLarge);
        }
        on_progress(Progress {
            received: content.len() as u64,
            total: Some(size),
        });
    }
}

/// The address, if it is a map of the only source.
fn allowed(address: &str) -> Result<Url> {
    let url: Url = address.parse().map_err(|_| Error::NotAllowed)?;
    let is_allowed = url.scheme() == "https"
        && url.host_str() == Some(HOST)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.path().starts_with("/data/")
        && url.path().ends_with(".geojson");
    if is_allowed {
        Ok(url)
    } else {
        Err(Error::NotAllowed)
    }
}

/// Chooses how to encrypt. It is what the updater uses, so the app has only one.
#[expect(deprecated, reason = "the other one needs more tools to build")]
fn use_ring() {
    // It fails if there is one already, which is as good.
    drop(rustls::crypto::ring::default_provider().install_default());
}

async fn fetch(
    url: Url,
    max_size: u64,
    mut on_progress: impl FnMut(Progress) + Send,
) -> Result<Vec<u8>> {
    use_ring();
    let client = Client::builder()
        .user_agent("Mora")
        // It would lead to another server.
        .redirect(Policy::none())
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .build()?;
    let mut response = client.get(url).send().await?;
    if !response.status().is_success() {
        return Err(Error::Network(format!("it answered {}", response.status())));
    }
    let total = response.content_length();
    if total.is_some_and(|total| total > max_size) {
        return Err(Error::TooLarge);
    }
    let mut content = Vec::new();
    let mut told = None;
    while let Some(chunk) = response.chunk().await? {
        content.extend_from_slice(&chunk);
        let received = content.len() as u64;
        if received > max_size {
            return Err(Error::TooLarge);
        }
        // One message for each percentage, not for each chunk.
        let percentage = total.map(|total| received * 100 / total.max(1));
        if percentage.is_none() || percentage != told {
            told = percentage;
            on_progress(Progress { received, total });
        }
    }
    Ok(content)
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use tempfile::NamedTempFile;
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    use super::*;

    #[test]
    fn only_maps_of_the_source_are_allowed() {
        let map = "https://www.geoboundaries.org/data/snapshots/1/gbOpen/PER/ADM1/a.geojson";
        assert!(allowed(map).is_ok());
        for address in [
            "http://www.geoboundaries.org/data/a.geojson",
            "https://geoboundaries.org.example.com/data/a.geojson",
            "https://www.geoboundaries.org@example.com/data/a.geojson",
            "https://user@www.geoboundaries.org/data/a.geojson",
            "https://www.geoboundaries.org:8443/data/a.geojson",
            "https://www.geoboundaries.org/data/../api/a.geojson",
            "https://www.geoboundaries.org/data/a.zip",
            "file:///data/a.geojson",
            "a.geojson",
        ] {
            assert!(
                matches!(allowed(address), Err(Error::NotAllowed)),
                "{address}"
            );
        }
    }

    async fn serve(answer: &'static str) -> Url {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}/", listener.local_addr().unwrap());
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = [0; 2048];
            let _ = stream.read(&mut request).await.unwrap();
            stream.write_all(answer.as_bytes()).await.unwrap();
        });
        address.parse().unwrap()
    }

    #[tokio::test]
    async fn a_download_says_its_progress() {
        let url = serve("HTTP/1.1 200 OK\r\ncontent-length: 4\r\n\r\nmaps").await;
        let mut last = None;
        let content = fetch(url, 10, |progress| last = Some(progress)).await;
        assert_eq!(content.unwrap(), b"maps");
        let done = Progress {
            received: 4,
            total: Some(4),
        };
        assert_eq!(last, Some(done));
    }

    #[tokio::test]
    async fn a_download_is_not_followed_elsewhere_nor_larger_than_allowed() {
        let moved = "HTTP/1.1 302 Found\r\nlocation: https://example.com/\r\n\r\n";
        let result = fetch(serve(moved).await, 10, |_| ()).await;
        assert!(matches!(result, Err(Error::Network(_))));
        // With and without saying its size.
        for answer in [
            "HTTP/1.1 200 OK\r\ncontent-length: 4\r\n\r\nmaps",
            "HTTP/1.1 200 OK\r\nconnection: close\r\n\r\nmaps",
        ] {
            let result = fetch(serve(answer).await, 3, |_| ()).await;
            assert!(matches!(result, Err(Error::TooLarge)));
        }
    }

    #[test]
    fn a_file_is_read_whole() {
        let mut file = NamedTempFile::new().unwrap();
        let content = vec![b'a'; CHUNK + 1];
        file.write_all(&content).unwrap();
        let mut steps = Vec::new();
        let result = read(file.path(), |progress| steps.push(progress.received)).unwrap();
        assert_eq!(result, content);
        assert_eq!(steps.last(), Some(&(CHUNK as u64 + 1)));
        let missing = read(Path::new("/does/not/exist.geojson"), |_| ());
        assert!(matches!(missing, Err(Error::Io(_))));
    }
}
