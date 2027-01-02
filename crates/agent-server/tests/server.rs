//! Talks to the server as an agent would, with plain text over a socket.

use std::sync::{Arc, Mutex};

use mora_agent_server::{AgentServer, Answer, Connection, Error, Message};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    sync::mpsc,
};

struct Setup {
    folder: TempDir,
    server: Arc<AgentServer>,
    connection: Connection,
    seen: Arc<Mutex<Vec<Message>>>,
}

/// A server whose interface answers every message with its own body.
async fn start() -> Setup {
    let folder = TempDir::new().unwrap();
    let server = Arc::new(AgentServer::new(folder.path().join("agent-key")));
    let seen = Arc::new(Mutex::new(Vec::new()));
    let (sender, mut receiver) = mpsc::unbounded_channel::<Message>();
    let connection = server
        .start(0, Box::new(move |message| sender.send(message).is_ok()))
        .await
        .unwrap();
    tokio::spawn({
        let (server, seen) = (Arc::clone(&server), Arc::clone(&seen));
        async move {
            while let Some(message) = receiver.recv().await {
                seen.lock().unwrap().push(message.clone());
                let answer = Answer {
                    status: 200,
                    content_type: Some("application/json".into()),
                    body: message.body,
                };
                server.answer(message.id, answer).await;
            }
        }
    });
    Setup {
        folder,
        server,
        connection,
        seen,
    }
}

impl Setup {
    fn host(&self) -> String {
        let (_, rest) = self.connection.url.split_once("//").unwrap();
        rest.split_once('/').unwrap().0.to_owned()
    }

    /// Sends a request and returns its status and its body.
    async fn send(&self, line: &str, headers: &[(&str, &str)], body: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(self.host()).await.unwrap();
        let headers: String = headers
            .iter()
            .map(|(name, value)| format!("{name}: {value}\r\n"))
            .collect();
        let request = format!(
            "{line} HTTP/1.1\r\nConnection: close\r\nContent-Length: {}\r\n{headers}\r\n{body}",
            body.len()
        );
        // It can answer and hang up before reading everything.
        drop(stream.write_all(request.as_bytes()).await);
        let mut response = Vec::new();
        drop(stream.read_to_end(&mut response).await);
        let response = String::from_utf8(response).unwrap();
        let (head, body) = response.split_once("\r\n\r\n").unwrap();
        let status = head.split(' ').nth(1).unwrap().parse().unwrap();
        (status, body.to_owned())
    }

    async fn status(&self, headers: &[(&str, &str)]) -> u16 {
        self.send("POST /mcp", headers, "{}").await.0
    }
}

#[tokio::test]
async fn passes_messages_with_the_key_and_their_answers() {
    let setup = start().await;
    let host = setup.host();
    let key = format!("Bearer {}", setup.connection.token);
    let headers = [
        ("Host", host.as_str()),
        ("Authorization", &key),
        ("Content-Type", "application/json"),
        ("Mcp-Protocol-Version", "2025-11-25"),
        ("Cookie", "a=1"),
    ];
    let reply = setup.send("POST /mcp", &headers, "{\"a\":1}").await;
    assert_eq!(reply, (200, "{\"a\":1}".into()));
    let seen = setup.seen.lock().unwrap();
    let names: Vec<_> = seen[0].headers.iter().map(|(name, _)| name).collect();
    assert_eq!(names, ["content-type", "mcp-protocol-version"]);
}

#[tokio::test]
async fn rejects_who_does_not_have_the_key() {
    let setup = start().await;
    let host = setup.host();
    let short = format!("Bearer {}", &setup.connection.token[..20]);
    assert_eq!(setup.status(&[("Host", &host)]).await, 401);
    for key in ["Bearer ", "Bearer wrong", "Basic abc", &short] {
        let headers = [("Host", host.as_str()), ("Authorization", key)];
        assert_eq!(setup.status(&headers).await, 401, "{key}");
    }
    assert!(setup.seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn rejects_web_pages_even_with_the_key() {
    let setup = start().await;
    let host = setup.host();
    let key = format!("Bearer {}", setup.connection.token);
    for origin in ["https://example.com", "http://localhost:3000", "null"] {
        let headers = [
            ("Host", host.as_str()),
            ("Authorization", key.as_str()),
            ("Origin", origin),
        ];
        assert_eq!(setup.status(&headers).await, 403, "{origin}");
    }
    let (_, port) = host.split_once(':').unwrap();
    for name in [format!("example.com:{port}"), "127.0.0.1:1".into()] {
        let headers = [("Host", name.as_str()), ("Authorization", &key)];
        assert_eq!(setup.status(&headers).await, 403, "{name}");
    }
    assert!(setup.seen.lock().unwrap().is_empty());
}

#[tokio::test]
async fn limits_what_it_accepts() {
    let setup = start().await;
    let host = setup.host();
    let key = format!("Bearer {}", setup.connection.token);
    let headers = [("Host", host.as_str()), ("Authorization", key.as_str())];
    assert_eq!(setup.send("GET /mcp", &headers, "").await.0, 405);
    assert_eq!(setup.send("POST /other", &headers, "").await.0, 404);
    let large = "a".repeat(4 * 1024 * 1024 + 1);
    assert_eq!(setup.send("POST /mcp", &headers, &large).await.0, 413);
}

#[tokio::test]
async fn a_new_key_replaces_the_earlier_one() {
    let setup = start().await;
    let host = setup.host();
    let old = format!("Bearer {}", setup.connection.token);
    let token = setup.server.renew_token().await.unwrap();
    let new = format!("Bearer {token}");
    let with = |key| [("Host", host.clone()), ("Authorization", key)];
    for (key, status) in [(old, 401), (new, 200)] {
        let headers = with(key);
        let headers = headers.each_ref().map(|(name, value)| (*name, &**value));
        assert_eq!(setup.status(&headers).await, status);
    }
}

#[tokio::test]
async fn keeps_the_key_between_starts_in_a_private_file() {
    let setup = start().await;
    let path = setup.folder.path().join("agent-key");
    assert_eq!(setup.connection.token_path, path);
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        setup.connection.token
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    setup.server.stop().await;
    let again = setup.server.start(0, Box::new(|_| false)).await.unwrap();
    assert_eq!(again.token, setup.connection.token);

    setup.server.stop().await;
    std::fs::write(&path, "damaged").unwrap();
    let repaired = setup.server.start(0, Box::new(|_| false)).await.unwrap();
    assert_ne!(repaired.token, "damaged");
}

#[tokio::test]
async fn stops_listening() {
    let setup = start().await;
    setup.server.stop().await;
    // The task that listens ends right after.
    for _ in 0..50 {
        if TcpStream::connect(setup.host()).await.is_err() {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    panic!("it still listens");
}

#[tokio::test]
async fn says_when_the_port_is_taken() {
    let setup = start().await;
    let (_, port) = setup.host().split_once(':').map(own).unwrap();
    let other = AgentServer::new(setup.folder.path().join("other"));
    let result = other.start(port, Box::new(|_| false)).await;
    assert!(matches!(result, Err(Error::PortInUse)));
}

fn own((host, port): (&str, &str)) -> (String, u16) {
    (host.to_owned(), port.parse().unwrap())
}

#[tokio::test]
async fn answers_even_if_the_interface_is_not_there() {
    let setup = start().await;
    setup.server.start(0, Box::new(|_| false)).await.unwrap();
    let host = setup.host();
    let key = format!("Bearer {}", setup.connection.token);
    let headers = [("Host", host.as_str()), ("Authorization", key.as_str())];
    assert_eq!(setup.status(&headers).await, 503);
}

#[tokio::test]
async fn sees_a_program_that_has_the_port_for_every_address() {
    let taken = tokio::net::TcpListener::bind("0.0.0.0:0").await.unwrap();
    let port = taken.local_addr().unwrap().port();
    let folder = TempDir::new().unwrap();
    let server = AgentServer::new(folder.path().join("agent-key"));
    let check = server.check_port(port).await;
    assert!(!check.is_free);
    assert!(check.suggestion.is_none_or(|next| next > port));
    let result = server.start(port, Box::new(|_| false)).await;
    assert!(matches!(result, Err(Error::PortInUse)));
    drop(taken);
    assert!(server.check_port(port).await.is_free);
}

#[tokio::test]
async fn moves_to_another_port_and_keeps_the_key() {
    let setup = start().await;
    let old = setup.host();
    let own_port = old.split_once(':').map(own).unwrap().1;
    assert!(setup.server.check_port(own_port).await.is_free);

    let taken = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = taken.local_addr().unwrap().port();
    let failed = setup.server.start(port, Box::new(|_| false)).await;
    assert!(matches!(failed, Err(Error::PortInUse)));
    assert!(TcpStream::connect(&old).await.is_ok());

    drop(taken);
    let moved = setup.server.start(port, Box::new(|_| false)).await.unwrap();
    assert_eq!(moved.url, format!("http://127.0.0.1:{port}/mcp"));
    assert_eq!(moved.token, setup.connection.token);
}
