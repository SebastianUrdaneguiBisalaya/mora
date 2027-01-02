//! What is accepted from the network, and in which order it is checked.

use std::{convert::Infallible, sync::Arc, time::Duration};

use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    HeaderMap, Method, Request, Response, StatusCode,
    body::{Bytes, Incoming},
    header::{self, HeaderValue},
    server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use tokio::{net::TcpListener, sync::Semaphore, task::JoinSet, time::timeout};

use crate::{Answer, Shared};

/// Path of the only address there is.
pub const PATH: &str = "/mcp";

/// Largest message: the data of a small table fits in it. Larger ones go in a file.
const MAX_BODY: usize = 4 * 1024 * 1024;
/// Agents open a few. More than these wait.
const MAX_CONNECTIONS: usize = 32;
/// A local program sends everything at once.
const READ_TIMEOUT: Duration = Duration::from_secs(15);
/// Importing the largest file takes less than this.
const ANSWER_TIMEOUT: Duration = Duration::from_secs(600);
/// Time to wait after the system refuses a connection, for example for having too many open.
const PAUSE: Duration = Duration::from_millis(100);

type Reply = Response<Full<Bytes>>;

/// Accepts connections until its task is aborted, which also ends all of them.
pub async fn serve(listener: TcpListener, port: u16, shared: Arc<Shared>) {
    let slots = Arc::new(Semaphore::new(MAX_CONNECTIONS));
    let mut connections = JoinSet::new();
    loop {
        // It is never closed.
        let Ok(slot) = Arc::clone(&slots).acquire_owned().await else {
            return;
        };
        while connections.try_join_next().is_some() {}
        let Ok((stream, _)) = listener.accept().await else {
            tokio::time::sleep(PAUSE).await;
            continue;
        };
        let shared = Arc::clone(&shared);
        connections.spawn(async move {
            let service = service_fn(move |request| {
                let shared = Arc::clone(&shared);
                async move { Ok::<_, Infallible>(reply(request, port, &shared).await) }
            });
            // A connection that breaks only matters to who opened it.
            drop(
                http1::Builder::new()
                    .timer(TokioTimer::new())
                    .header_read_timeout(READ_TIMEOUT)
                    .serve_connection(TokioIo::new(stream), service)
                    .await,
            );
            drop(slot);
        });
    }
}

async fn reply(request: Request<Incoming>, port: u16, shared: &Shared) -> Reply {
    let headers = request.headers();
    if !is_local(headers, port) || headers.contains_key(header::ORIGIN) {
        return empty(StatusCode::FORBIDDEN);
    }
    if request.uri().path() != PATH {
        return empty(StatusCode::NOT_FOUND);
    }
    if !bearer(headers).is_some_and(|token| shared.accepts(token)) {
        let mut response = empty(StatusCode::UNAUTHORIZED);
        response
            .headers_mut()
            .insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
        return response;
    }
    // Each message is answered on its own: there are no sessions to open or close.
    if request.method() != Method::POST {
        let mut response = empty(StatusCode::METHOD_NOT_ALLOWED);
        response
            .headers_mut()
            .insert(header::ALLOW, HeaderValue::from_static("POST"));
        return response;
    }
    let headers = protocol_headers(headers);
    let body = Limited::new(request.into_body(), MAX_BODY).collect();
    let body = match timeout(READ_TIMEOUT, body).await {
        Ok(Ok(body)) => body.to_bytes(),
        Ok(Err(error)) if error.is::<http_body_util::LengthLimitError>() => {
            return empty(StatusCode::PAYLOAD_TOO_LARGE);
        }
        Ok(Err(_)) => return empty(StatusCode::BAD_REQUEST),
        Err(_) => return empty(StatusCode::REQUEST_TIMEOUT),
    };
    let Ok(body) = String::from_utf8(body.into()) else {
        return empty(StatusCode::BAD_REQUEST);
    };
    match timeout(ANSWER_TIMEOUT, shared.ask(headers, body)).await {
        Ok(Some(answer)) => written(answer),
        Ok(None) => empty(StatusCode::SERVICE_UNAVAILABLE),
        Err(_) => empty(StatusCode::GATEWAY_TIMEOUT),
    }
}

/// A web page can point its own domain to this computer. The browser still
/// sends the name of that domain, which gives it away.
fn is_local(headers: &HeaderMap, port: u16) -> bool {
    headers
        .get(header::HOST)
        .and_then(|host| host.to_str().ok())
        .and_then(|host| host.rsplit_once(':'))
        .is_some_and(|(name, sent)| {
            (name == "127.0.0.1" || name.eq_ignore_ascii_case("localhost"))
                && sent.parse() == Ok(port)
        })
}

fn bearer(headers: &HeaderMap) -> Option<&str> {
    let (scheme, token) = headers
        .get(header::AUTHORIZATION)?
        .to_str()
        .ok()?
        .split_once(' ')?;
    scheme
        .eq_ignore_ascii_case("bearer")
        .then_some(token.trim())
}

/// Only what the protocol uses. The key never leaves this crate this way.
fn protocol_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    headers
        .iter()
        .filter(|(name, _)| {
            **name == header::ACCEPT
                || **name == header::CONTENT_TYPE
                || name.as_str().starts_with("mcp-")
        })
        .filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_owned())))
        .collect()
}

fn empty(status: StatusCode) -> Reply {
    let mut response = Response::new(Full::default());
    *response.status_mut() = status;
    response
}

fn written(answer: Answer) -> Reply {
    let Ok(status) = StatusCode::from_u16(answer.status) else {
        return empty(StatusCode::BAD_GATEWAY);
    };
    let mut response = Response::new(Full::from(answer.body));
    *response.status_mut() = status;
    if let Some(kind) = answer
        .content_type
        .and_then(|kind| HeaderValue::from_str(&kind).ok())
    {
        response.headers_mut().insert(header::CONTENT_TYPE, kind);
    }
    response
}
