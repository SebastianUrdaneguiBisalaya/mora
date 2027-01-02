//! Commands that connect the interface with the `mora-agent-server` crate.

use mora_agent_server::{AgentServer, Answer, Connection, Message, PortCheck, Result};
use tauri::{State, ipc::Channel};

/// Lets agents connect. Each of their messages goes through the channel.
#[tauri::command]
pub async fn agent_server_start(
    server: State<'_, AgentServer>,
    port: u16,
    on_message: Channel<Message>,
) -> Result<Connection> {
    server
        .start(
            port,
            Box::new(move |message| on_message.send(message).is_ok()),
        )
        .await
}

/// Looks whether a port can be used.
#[tauri::command]
pub async fn agent_server_check_port(
    server: State<'_, AgentServer>,
    port: u16,
) -> Result<PortCheck> {
    Ok(server.check_port(port).await)
}

/// Stops listening. Nothing happens if it was not.
#[tauri::command]
pub async fn agent_server_stop(server: State<'_, AgentServer>) -> Result<()> {
    server.stop().await;
    Ok(())
}

/// Answers a message.
#[tauri::command]
pub async fn agent_server_answer(
    server: State<'_, AgentServer>,
    id: u64,
    answer: Answer,
) -> Result<()> {
    server.answer(id, answer).await;
    Ok(())
}

/// Replaces the key, so the agents that have the earlier one cannot connect.
#[tauri::command]
pub async fn agent_server_renew_token(server: State<'_, AgentServer>) -> Result<String> {
    server.renew_token().await
}
