//! Cross-language safe integers.
//!
//! JavaScript cannot represent every `u64` exactly. Any field whose range can exceed 2^53 - 1 travels
//! as a decimal string, so a value never silently loses precision in the browser.

use std::borrow::Cow;
use std::fmt;

use schemars::{JsonSchema, Schema, SchemaGenerator};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Largest integer JavaScript represents exactly (2^53 - 1).
pub const JS_MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// A `u64` that serializes as a decimal string.
///
/// Deserialization accepts only a decimal string; a JSON number is rejected so that precision loss
/// can never happen silently.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct JsSafeU64(u64);

impl JsSafeU64 {
    /// Wraps a value.
    pub const fn new(value: u64) -> Self {
        Self(value)
    }

    /// Returns the wrapped value.
    pub const fn get(self) -> u64 {
        self.0
    }

    /// Reports whether the value exceeds [`JS_MAX_SAFE_INTEGER`].
    pub const fn exceeds_js_safe_integer(self) -> bool {
        self.0 > JS_MAX_SAFE_INTEGER
    }
}

impl fmt::Display for JsSafeU64 {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.0)
    }
}

impl Serialize for JsSafeU64 {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for JsSafeU64 {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let raw = String::deserialize(deserializer)?;
        raw.parse::<u64>()
            .map(Self)
            .map_err(|_| serde::de::Error::custom("expected an unsigned decimal string"))
    }
}

impl JsonSchema for JsSafeU64 {
    fn schema_name() -> Cow<'static, str> {
        Cow::Borrowed("JsSafeU64")
    }

    fn json_schema(_generator: &mut SchemaGenerator) -> Schema {
        schemars::json_schema!({
            "type": "string",
            "pattern": "^[0-9]+$",
            "description": "Unsigned 64-bit value encoded as a decimal string so it stays exact in JavaScript."
        })
    }
}

#[cfg(test)]
mod tests {
    use super::{JS_MAX_SAFE_INTEGER, JsSafeU64};

    #[test]
    fn round_trips_as_a_string() {
        let value = JsSafeU64::new(JS_MAX_SAFE_INTEGER + 2);
        let encoded = serde_json::to_string(&value).expect("serializes");
        assert_eq!(encoded, "\"9007199254740993\"");
        let decoded: JsSafeU64 = serde_json::from_str(&encoded).expect("deserializes");
        assert_eq!(decoded, value);
        assert!(decoded.exceeds_js_safe_integer());
    }

    #[test]
    fn rejects_json_numbers() {
        assert!(serde_json::from_str::<JsSafeU64>("42").is_err());
        assert!(serde_json::from_str::<JsSafeU64>("\"-1\"").is_err());
    }
}
