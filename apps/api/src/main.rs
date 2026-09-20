//! VisuLog API process entry point.
//!
//! BOOT-001 provides only the process boundary and a liveness endpoint.

use std::net::SocketAddr;

use tracing::info;
use tracing_subscriber::EnvFilter;

use visulog_api::{DEFAULT_ADDR, ENV_ADDR, SERVICE_NAME, router};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_env("VISULOG_LOG").unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let configured = std::env::var(ENV_ADDR).unwrap_or_else(|_| DEFAULT_ADDR.to_owned());
    let addr: SocketAddr = configured.parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    info!(
        service = SERVICE_NAME,
        address = %listener.local_addr()?,
        "VisuLog API listening"
    );

    axum::serve(listener, router())
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

/// Stops the server on Ctrl-C. No other shutdown path exists at bootstrap.
async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
