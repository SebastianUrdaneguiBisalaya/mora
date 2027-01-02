//! Commands that look for a new version, download it and install it.
//!
//! The updater plugin does the work. Its own commands are not used because they
//! do not say the size before downloading.

use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

use serde::{
    Serialize,
    ser::{SerializeStruct, Serializer},
};
use tauri::{AppHandle, Runtime, State, async_runtime::spawn_blocking, ipc::Channel};
use tauri_plugin_updater::{Error as UpdaterError, Update, Updater, UpdaterExt};

/// Without an answer in this time, it is like having no internet.
const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
/// The size is only informative, so it is not worth a longer wait.
const SIZE_TIMEOUT: Duration = Duration::from_secs(5);

/// The new version of this session. Closing the app forgets it.
#[derive(Default)]
pub struct Updates {
    found: Mutex<Option<Update>>,
    ready: Mutex<Option<Arc<Package>>>,
}

/// A downloaded version, with its signature already checked.
struct Package {
    update: Update,
    bytes: Vec<u8>,
}

/// A version newer than the installed one.
#[derive(Debug, Serialize)]
pub struct NewVersion {
    version: String,
    notes: Option<String>,
    /// Bytes of the download. `None` if the server does not say it.
    size: Option<u64>,
}

/// What was downloaded so far, in bytes.
#[derive(Debug, Clone, Serialize)]
pub struct Progress {
    received: u64,
    total: Option<u64>,
}

/// Why a version was not found, downloaded or installed.
#[derive(Debug)]
pub enum Error {
    /// The server did not answer, or not with what was expected.
    Network(String),
    /// The download is not signed with Mora's key, or not for that version.
    Signature(String),
    /// The app could not be replaced.
    Install(String),
    /// There is nothing to download or install.
    Nothing,
}

impl From<UpdaterError> for Error {
    fn from(error: UpdaterError) -> Self {
        let message = error.to_string();
        match error {
            UpdaterError::Minisign(_)
            | UpdaterError::Base64(_)
            | UpdaterError::SignatureUtf8(_)
            | UpdaterError::SignedVersionMismatch { .. }
            | UpdaterError::MissingSignedVersion => Self::Signature(message),
            _ => Self::Network(message),
        }
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let (code, message) = match self {
            Self::Network(message) => ("network", message.as_str()),
            Self::Signature(message) => ("signature", message.as_str()),
            Self::Install(message) => ("install", message.as_str()),
            Self::Nothing => ("nothing", "there is no new version"),
        };
        let mut state = serializer.serialize_struct("Error", 2)?;
        state.serialize_field("code", code)?;
        state.serialize_field("message", message)?;
        state.end()
    }
}

/// Looks for a newer version.
#[tauri::command]
pub async fn update_check<R: Runtime>(
    app: AppHandle<R>,
    updates: State<'_, Updates>,
) -> Result<Option<NewVersion>, Error> {
    let updater = app.updater_builder().timeout(CHECK_TIMEOUT).build()?;
    let Some(update) = find(&updater).await? else {
        return Ok(None);
    };
    let version = NewVersion {
        version: update.version.clone(),
        notes: update.body.clone(),
        size: size_of(&update).await,
    };
    *updates.found.lock().map_err(|_| Error::Nothing)? = Some(update);
    Ok(Some(version))
}

/// Downloads the version that was found and checks its signature.
#[tauri::command]
pub async fn update_download(
    updates: State<'_, Updates>,
    on_progress: Channel<Progress>,
) -> Result<(), Error> {
    let found = updates.found.lock().map_err(|_| Error::Nothing)?.clone();
    let update = found.ok_or(Error::Nothing)?;
    let bytes = download(&update, |progress| drop(on_progress.send(progress))).await?;
    *updates.ready.lock().map_err(|_| Error::Nothing)? = Some(Arc::new(Package { update, bytes }));
    Ok(())
}

/// Installs the downloaded version and opens the app again.
#[tauri::command]
pub async fn update_install<R: Runtime>(
    app: AppHandle<R>,
    updates: State<'_, Updates>,
) -> Result<(), Error> {
    let ready = updates.ready.lock().map_err(|_| Error::Nothing)?.clone();
    let package = ready.ok_or(Error::Nothing)?;
    // In development there is no app to replace, only the folder of the build.
    if tauri::is_dev() {
        return Ok(());
    }
    // On Windows this closes the app, and the installer opens it again.
    spawn_blocking(move || package.update.install(&package.bytes))
        .await
        .map_err(|error| Error::Install(error.to_string()))?
        .map_err(|error| match error.into() {
            Error::Network(message) => Error::Install(message),
            other => other,
        })?;
    app.restart()
}

async fn find(updater: &Updater) -> Result<Option<Update>, Error> {
    let found = updater.check().await?;
    Ok(found.map(|mut update| {
        // It would also limit the whole download, which can be slow.
        update.timeout = None;
        update
    }))
}

/// Downloads a version. It fails if its signature is not valid.
async fn download(update: &Update, on_progress: impl Fn(Progress)) -> Result<Vec<u8>, Error> {
    let mut received = 0;
    let mut told = None;
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                // One message for each percentage, not for each chunk.
                let percentage = total.map(|total| received * 100 / total.max(1));
                if percentage.is_none() || percentage != told {
                    told = percentage;
                    on_progress(Progress { received, total });
                }
            },
            || (),
        )
        .await?;
    Ok(bytes)
}

/// Asks for the size without downloading the file.
async fn size_of(update: &Update) -> Option<u64> {
    let response = reqwest::Client::new()
        .head(update.download_url.clone())
        .timeout(SIZE_TIMEOUT)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    let length = response.headers().get(reqwest::header::CONTENT_LENGTH)?;
    length.to_str().ok()?.parse().ok()
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use serde_json::json;
    use tauri::{
        App,
        test::{MockRuntime, mock_builder},
    };
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    use super::*;

    /// A key made only for these tests, and what it signed for the version 9.9.9.
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDlGQzFDMkRCQzIxMzc0OTQKUldTVWRCUEMyOExCbjc3bnBEZkd5Y0ZtcHRPc0YvVXpWSTF6TE8vMU5OZ2Vrb1J1dkFFRXNZSEYK";
    const SIGNATURE: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTVWRCUEMyOExCbitPcHFQN1Eydm9wWXVnbXVzOGxLTlhaVWpoYjkrcTNFS3ZoY3pyTENZbHF3cTc2U0wyVHlTQmtkSnNkOHVyRHBOR0kvemxWejBpVEFYMlhJT2VFdkFzPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4ODUwNTI3CWZpbGU6dXBkYXRlLmJpbgl2ZXJzaW9uOjkuOS45Cm42ckdLaUY1dnlMVGVpUTJXMjE5VzZrdVhJd0V5LzV4ZURoUzI2eGV6NHM0RGR4dUY2T21xSi9uS2RUWWl6SXAxRmE1M1U1cTlXQU43SkFvYWN0dkRRPT0K";
    const SIGNED: &str = "the new version";

    /// Serves the file of versions at `/latest.json` and `content` at any other address.
    async fn serve(version: &str, content: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let platform = json!({ "url": format!("{address}/file"), "signature": SIGNATURE });
        let latest = json!({
            "version": version,
            "notes": "- Faster",
            "platforms": { "test": platform }
        })
        .to_string();
        tauri::async_runtime::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                let mut request = [0; 4096];
                let length = stream.read(&mut request).await.unwrap();
                let request = String::from_utf8_lossy(&request[..length]);
                let body = if request.contains("/latest.json") {
                    latest.as_str()
                } else {
                    content
                };
                let head = format!(
                    "HTTP/1.1 200 OK\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                    body.len()
                );
                let body = if request.starts_with("HEAD") {
                    ""
                } else {
                    body
                };
                let answer = format!("{head}{body}");
                stream.write_all(answer.as_bytes()).await.unwrap();
            }
        });
        format!("{address}/latest.json")
    }

    fn app() -> App<MockRuntime> {
        mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(crate::context())
            .unwrap()
    }

    async fn look(app: &App<MockRuntime>, address: &str) -> Result<Option<Update>, Error> {
        let updater = app
            .updater_builder()
            .pubkey(KEY)
            .target("test")
            .endpoints(vec![address.parse().unwrap()])?
            .build()?;
        find(&updater).await
    }

    #[tokio::test]
    async fn downloads_what_mora_signed_and_says_how_much_is_left() {
        let app = app();
        let address = serve("9.9.9", SIGNED).await;
        let update = look(&app, &address).await.unwrap().unwrap();
        assert_eq!(update.body.as_deref(), Some("- Faster"));
        let size = SIGNED.len() as u64;
        assert_eq!(size_of(&update).await, Some(size));

        let last = RefCell::new(None);
        let bytes = download(&update, |progress| *last.borrow_mut() = Some(progress)).await;
        assert_eq!(bytes.unwrap(), SIGNED.as_bytes());
        let last = last.into_inner().unwrap();
        assert_eq!((last.received, last.total), (size, Some(size)));
    }

    #[tokio::test]
    async fn rejects_a_file_that_mora_did_not_sign() {
        let app = app();
        let address = serve("9.9.9", "another version").await;
        let update = look(&app, &address).await.unwrap().unwrap();
        let result = download(&update, |_| ()).await;
        assert!(matches!(result, Err(Error::Signature(_))));
        // Nor is it installed if it comes from somewhere else.
        assert!(update.install("another version").is_err());
    }

    /// Otherwise an old version with known problems could be offered as a new one.
    #[tokio::test]
    async fn rejects_a_file_signed_for_another_version() {
        let app = app();
        let address = serve("10.0.0", SIGNED).await;
        let update = look(&app, &address).await.unwrap().unwrap();
        let result = download(&update, |_| ()).await;
        assert!(matches!(result, Err(Error::Signature(_))));
    }

    #[tokio::test]
    async fn offers_nothing_older_and_fails_without_a_server() {
        let app = app();
        let address = serve("0.0.1", SIGNED).await;
        assert!(look(&app, &address).await.unwrap().is_none());
        let result = look(&app, "http://127.0.0.1:1/latest.json").await;
        assert!(matches!(result, Err(Error::Network(_))));
    }
}
