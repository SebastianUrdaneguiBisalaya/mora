//! The address where the user's agents connect to Mora.
//!
//! A web view cannot open a port, so this listens for it: it checks who calls
//! and passes each message to the interface, which answers it. It knows nothing
//! about what the messages say.
//!
//! It only accepts connections from this computer, with the key of the user,
//! and never from a web page.

#![warn(missing_docs)]

mod error;
mod http;
mod token;

use std::{
    collections::HashMap,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError, RwLock,
        atomic::{AtomicU64, Ordering},
    },
};

use serde::{Deserialize, Serialize};
use tokio::{net::TcpListener, sync::oneshot, task::AbortHandle};

pub use error::Error;

/// Result of an operation of the server.
pub type Result<T> = std::result::Result<T, Error>;

/// Where agents find Mora. It is always the same one, because they remember it.
pub const PORT: u16 = 4317;

/// A message of an agent that already showed the key.
#[derive(Debug, Clone, Serialize)]
pub struct Message {
    /// Names it, to answer it.
    pub id: u64,
    /// Headers of the protocol, with their names in lowercase.
    pub headers: Vec<(String, String)>,
    /// JSON text.
    pub body: String,
}

/// What the interface answers to a message.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    /// HTTP status.
    pub status: u16,
    /// Type of the body, if there is one.
    pub content_type: Option<String>,
    /// Text of the answer.
    pub body: String,
}

/// What an agent needs to connect.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    /// Address of the server.
    pub url: String,
    /// Key that every message must carry.
    pub token: String,
    /// File with the key.
    pub token_path: PathBuf,
}

/// Receives the messages. Returns whether someone will answer.
pub type OnMessage = Box<dyn Fn(Message) -> bool + Send + Sync>;

/// What the connections share.
struct Shared {
    token: RwLock<String>,
    on_message: RwLock<OnMessage>,
    waiting: Mutex<HashMap<u64, oneshot::Sender<Answer>>>,
    next: AtomicU64,
}

impl Shared {
    fn waiting(&self) -> MutexGuard<'_, HashMap<u64, oneshot::Sender<Answer>>> {
        self.waiting.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn accepts(&self, sent: &str) -> bool {
        let token = self.token.read().unwrap_or_else(PoisonError::into_inner);
        token::matches(sent, &token)
    }

    /// Passes a message on and waits for its answer. `None` if nobody gives one.
    async fn ask(&self, headers: Vec<(String, String)>, body: String) -> Option<Answer> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = oneshot::channel();
        self.waiting().insert(id, sender);
        // Also when the agent hangs up, which drops this future.
        let _forget = Forget { shared: self, id };
        let is_heard = {
            let on_message = self
                .on_message
                .read()
                .unwrap_or_else(PoisonError::into_inner);
            on_message(Message { id, headers, body })
        };
        if !is_heard {
            return None;
        }
        receiver.await.ok()
    }
}

struct Forget<'a> {
    shared: &'a Shared,
    id: u64,
}

impl Drop for Forget<'_> {
    fn drop(&mut self) {
        self.shared.waiting().remove(&self.id);
    }
}

struct Running {
    shared: Arc<Shared>,
    port: u16,
    task: AbortHandle,
}

impl Drop for Running {
    fn drop(&mut self) {
        self.task.abort();
    }
}

/// The server, listening or not.
pub struct AgentServer {
    token_path: PathBuf,
    port: u16,
    running: tokio::sync::Mutex<Option<Running>>,
}

impl AgentServer {
    /// Prepares the server, without listening yet. Tests use port 0, which is any free one.
    #[must_use]
    pub fn new(token_path: PathBuf, port: u16) -> Self {
        Self {
            token_path,
            port,
            running: tokio::sync::Mutex::default(),
        }
    }

    /// Starts to listen. If it already does, only who receives the messages changes.
    ///
    /// # Errors
    ///
    /// Fails if the port is taken, or if the key cannot be read or created.
    pub async fn start(&self, on_message: OnMessage) -> Result<Connection> {
        let mut running = self.running.lock().await;
        if let Some(Running { shared, port, .. }) = running.as_ref() {
            *shared
                .on_message
                .write()
                .unwrap_or_else(PoisonError::into_inner) = on_message;
            // Those who received the earlier ones are gone, and will not answer.
            shared.waiting().clear();
            let token = shared
                .token
                .read()
                .unwrap_or_else(PoisonError::into_inner)
                .clone();
            return Ok(self.connection(*port, token));
        }
        let token = self.with_file(token::load).await?;
        // Not `0.0.0.0`: other computers must not even see it.
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, self.port))
            .await
            .map_err(|error| match error.kind() {
                std::io::ErrorKind::AddrInUse => Error::PortInUse,
                _ => error.into(),
            })?;
        let port = listener.local_addr()?.port();
        let shared = Arc::new(Shared {
            token: RwLock::new(token.clone()),
            on_message: RwLock::new(on_message),
            waiting: Mutex::default(),
            next: AtomicU64::new(1),
        });
        let task = tokio::spawn(http::serve(listener, port, Arc::clone(&shared))).abort_handle();
        *running = Some(Running { shared, port, task });
        Ok(self.connection(port, token))
    }

    /// Stops listening and hangs up on everyone.
    pub async fn stop(&self) {
        self.running.lock().await.take();
    }

    /// Gives the answer to a message. Nothing happens if the agent hung up.
    pub async fn answer(&self, id: u64, answer: Answer) {
        if let Some(Running { shared, .. }) = self.running.lock().await.as_ref()
            && let Some(sender) = shared.waiting().remove(&id)
        {
            drop(sender.send(answer));
        }
    }

    /// Changes the key. From then on, whoever has the earlier one is rejected.
    ///
    /// # Errors
    ///
    /// Fails if the new key cannot be stored. Then the earlier one still works.
    pub async fn renew_token(&self) -> Result<String> {
        let running = self.running.lock().await;
        let token = self.with_file(token::create).await?;
        if let Some(Running { shared, .. }) = running.as_ref() {
            shared
                .token
                .write()
                .unwrap_or_else(PoisonError::into_inner)
                .clone_from(&token);
        }
        Ok(token)
    }

    fn connection(&self, port: u16, token: String) -> Connection {
        Connection {
            url: format!("http://{}:{port}{}", Ipv4Addr::LOCALHOST, http::PATH),
            token,
            token_path: self.token_path.clone(),
        }
    }

    /// Files block their thread, so they must not be used on the async runtime.
    async fn with_file(&self, work: fn(&Path) -> Result<String>) -> Result<String> {
        let path = self.token_path.clone();
        tokio::task::spawn_blocking(move || work(&path))
            .await
            .unwrap_or_else(|error| Err(std::io::Error::other(error).into()))
    }
}
