//! Opaque graph identifiers.
//!
//! IDs are caller-supplied and stable: renaming a label never changes identity. The domain never
//! generates an ID, which keeps validation deterministic and keeps the crate free of random sources.
//! An ID source belongs to a later API or UI task.

use std::fmt;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::error::IdError;

/// Maximum identifier length in bytes.
pub const MAX_ID_BYTES: usize = 128;

macro_rules! id_type {
    ($name:ident, $what:literal) => {
        #[doc = concat!("Opaque, caller-supplied identifier for a ", $what, ".")]
        #[derive(
            Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, JsonSchema,
        )]
        #[serde(transparent)]
        #[schemars(transparent)]
        pub struct $name(String);

        impl $name {
            /// Validates and wraps a caller-supplied identifier.
            ///
            /// # Errors
            ///
            /// Returns [`IdError`] when the value is empty, longer than [`MAX_ID_BYTES`], or contains
            /// anything other than printable ASCII without whitespace.
            pub fn new(value: impl Into<String>) -> Result<Self, IdError> {
                let value = value.into();
                validate_id(&value)?;
                Ok(Self(value))
            }

            /// Borrows the identifier text.
            pub fn as_str(&self) -> &str {
                &self.0
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str(&self.0)
            }
        }
    };
}

id_type!(GraphId, "graph");
id_type!(NodeId, "node");
id_type!(EdgeId, "edge");

/// Validates identifier text without allocating.
pub(crate) fn validate_id(value: &str) -> Result<(), IdError> {
    if value.is_empty() {
        return Err(IdError {
            reason: "identifier must not be empty",
        });
    }
    if value.len() > MAX_ID_BYTES {
        return Err(IdError {
            reason: "identifier exceeds 128 bytes",
        });
    }
    if !value.bytes().all(|byte| (0x21..=0x7E).contains(&byte)) {
        return Err(IdError {
            reason: "identifier must be printable ASCII without whitespace",
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{MAX_ID_BYTES, NodeId, validate_id};

    #[test]
    fn accepts_printable_ascii() {
        assert_eq!(NodeId::new("svc-api").expect("valid").as_str(), "svc-api");
    }

    #[test]
    fn rejects_empty_whitespace_non_ascii_and_overlong() {
        assert!(validate_id("").is_err());
        assert!(validate_id("has space").is_err());
        assert!(validate_id("tab\there").is_err());
        assert!(validate_id("café").is_err());
        assert!(validate_id(&"a".repeat(MAX_ID_BYTES + 1)).is_err());
        assert!(validate_id(&"a".repeat(MAX_ID_BYTES)).is_ok());
    }
}
