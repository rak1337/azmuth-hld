//! Azmuth HLD API process entry point.
//!
//! BOOT-001 provides only the process boundary and a liveness endpoint.

use std::net::SocketAddr;

use tracing::info;
use tracing_subscriber::EnvFilter;

use azmuth_hld_api::{AccessPolicy, DEFAULT_ADDR, ENV_ADDR, SERVICE_NAME, router_with_access};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_env("AZMUTH_HLD_LOG").unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let configured = std::env::var(ENV_ADDR).unwrap_or_else(|_| DEFAULT_ADDR.to_owned());
    let addr: SocketAddr = configured.parse()?;
    require_loopback(addr)?;
    let policy = AccessPolicy::from_env()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    info!(
        service = SERVICE_NAME,
        address = %listener.local_addr()?,
        "Azmuth HLD API listening"
    );

    axum::serve(listener, router_with_access(policy))
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

/// Stops the server on Ctrl-C. No other shutdown path exists at bootstrap.
async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}

/// This local-only process must not listen on public or wildcard interfaces.
fn require_loopback(addr: SocketAddr) -> Result<(), std::io::Error> {
    if addr.ip().is_loopback() {
        Ok(())
    } else {
        Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "API binding is restricted to loopback; public exposure is not supported",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::require_loopback;

    #[test]
    fn allows_ipv4_and_ipv6_loopback() {
        for addr in ["127.0.0.1:8080", "127.0.0.2:8080", "[::1]:8080"] {
            assert!(require_loopback(addr.parse().unwrap()).is_ok());
        }
    }

    #[test]
    fn refuses_wildcards_and_non_loopback_interfaces() {
        for addr in [
            "0.0.0.0:8080",
            "[::]:8080",
            "192.168.1.2:8080",
            "203.0.113.1:8080",
        ] {
            assert_eq!(
                require_loopback(addr.parse().unwrap()).unwrap_err().kind(),
                std::io::ErrorKind::PermissionDenied
            );
        }
    }
}
