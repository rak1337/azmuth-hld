//! Local transport access and bounded, process-wide request admission.
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::http::{
    StatusCode,
    header::{AUTHORIZATION, RETRY_AFTER, WWW_AUTHENTICATE},
};
use axum::{
    extract::{Request, State},
    middleware::Next,
    response::{IntoResponse, Response},
};

/// Optional local bearer access and a shared graph-request budget.
#[derive(Clone)]
pub struct AccessPolicy {
    token: Option<Arc<str>>,
    requests_per_minute: u32,
    window: Arc<Mutex<(Instant, u32)>>,
}

impl AccessPolicy {
    /// Construct a policy without disclosing credentials in errors or Debug output.
    pub fn new(token: Option<String>, requests_per_minute: u32) -> Result<Self, std::io::Error> {
        if !(1..=10_000).contains(&requests_per_minute)
            || token.as_ref().is_some_and(|token| {
                !(32..=256).contains(&token.len())
                    || !token
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || b"-._~".contains(&byte))
            })
        {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "invalid API access configuration",
            ));
        }
        Ok(Self {
            token: token.map(Arc::from),
            requests_per_minute,
            window: Arc::new(Mutex::new((Instant::now(), 0))),
        })
    }

    /// Read server-only credentials; absent token means local development mode.
    pub fn from_env() -> Result<Self, std::io::Error> {
        let token = match std::env::var("AZMUTH_HLD_API_TOKEN") {
            Ok(value) => Some(value),
            Err(std::env::VarError::NotPresent) => None,
            Err(_) => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    "invalid API access configuration",
                ));
            }
        };
        let rate = match std::env::var("AZMUTH_HLD_API_REQUESTS_PER_MINUTE") {
            Ok(value) => value.parse().map_err(|_| {
                std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    "invalid API request budget",
                )
            })?,
            Err(std::env::VarError::NotPresent) => 60,
            Err(_) => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidInput,
                    "invalid API request budget",
                ));
            }
        };
        Self::new(token, rate)
    }
}

fn same_token(expected: &str, candidate: &str) -> bool {
    // Fixed upper bound: no early exit on a matching credential prefix.
    let mut difference = expected.len() ^ candidate.len();
    for index in 0..256 {
        difference |= usize::from(
            expected.as_bytes().get(index).copied().unwrap_or(0)
                ^ candidate.as_bytes().get(index).copied().unwrap_or(0),
        );
    }
    difference == 0
}

pub(crate) async fn admit(
    State(policy): State<AccessPolicy>,
    request: Request,
    next: Next,
) -> Response {
    if request.uri().path() == "/health" {
        return next.run(request).await;
    }
    if let Some(expected) = &policy.token {
        let mut values = request.headers().get_all(AUTHORIZATION).iter();
        let candidate = values
            .next()
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "));
        if values.next().is_some()
            || !candidate.is_some_and(|candidate| same_token(expected, candidate))
        {
            return (
                StatusCode::UNAUTHORIZED,
                [(WWW_AUTHENTICATE, "Bearer")],
                "Authentication required",
            )
                .into_response();
        }
    }
    let admitted = match policy.window.lock() {
        Ok(mut window) => {
            if window.0.elapsed() >= Duration::from_secs(60) {
                *window = (Instant::now(), 0);
            }
            if window.1 >= policy.requests_per_minute {
                false
            } else {
                window.1 += 1;
                true
            }
        }
        Err(_) => {
            return (StatusCode::SERVICE_UNAVAILABLE, "Admission unavailable").into_response();
        }
    };
    if !admitted {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            [(RETRY_AFTER, "60")],
            "Request budget exhausted",
        )
            .into_response();
    }
    next.run(request).await
}
