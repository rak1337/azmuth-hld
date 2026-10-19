//! Integer-time serialization on directed physical channels, independent of request topology.
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy)]
pub(crate) struct WireSpec {
    pub propagation_ms: u64,
    pub bandwidth_bytes_per_sec: Option<u64>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct WireTiming {
    pub start_ms: u64,
    pub end_ms: u64,
    pub arrival_ms: u64,
}

/// A reservation includes serialization only; propagation does not occupy the channel.
/// Opposite directions have separate clocks. No graph edge or reply is invented here.
#[derive(Debug, Clone, Default)]
pub(crate) struct WireClock {
    free_at: BTreeMap<(usize, usize), u64>,
}
impl WireClock {
    /// Refuse invalid/beyond-budget packets without consuming a future serialization slot.
    pub fn reserve(
        &mut self,
        from: usize,
        to: usize,
        now: u64,
        bytes: u64,
        spec: WireSpec,
        limit: u64,
    ) -> Option<WireTiming> {
        let serialization = match spec.bandwidth_bytes_per_sec {
            Some(0) => return None,
            Some(bandwidth) => {
                u64::try_from((u128::from(bytes) * 1000).div_ceil(u128::from(bandwidth))).ok()?
            }
            None => 0,
        };
        let start_ms = if spec.bandwidth_bytes_per_sec.is_some() {
            now.max(*self.free_at.get(&(from, to)).unwrap_or(&0))
        } else {
            now
        };
        let end_ms = start_ms.checked_add(serialization)?;
        let arrival_ms = end_ms.checked_add(spec.propagation_ms)?;
        if arrival_ms > limit {
            return None;
        }
        self.free_at.insert((from, to), end_ms);
        Some(WireTiming {
            start_ms,
            end_ms,
            arrival_ms,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn directions_serialize_independently_and_clones_preserve_backlog() {
        let mut clock = WireClock::default();
        let spec = WireSpec {
            propagation_ms: 10,
            bandwidth_bytes_per_sec: Some(1000),
        };
        assert_eq!(
            clock.reserve(0, 1, 0, 100, spec, 1000),
            Some(WireTiming {
                start_ms: 0,
                end_ms: 100,
                arrival_ms: 110
            })
        );
        let mut restored = clock.clone();
        assert_eq!(
            clock.reserve(1, 0, 10, 20, spec, 1000),
            Some(WireTiming {
                start_ms: 10,
                end_ms: 30,
                arrival_ms: 40
            })
        );
        let queued = clock.reserve(0, 1, 10, 50, spec, 1000);
        assert_eq!(
            queued,
            Some(WireTiming {
                start_ms: 100,
                end_ms: 150,
                arrival_ms: 160
            })
        );
        assert_eq!(restored.reserve(0, 1, 10, 50, spec, 1000), queued);
    }
    #[test]
    fn rejected_transmissions_do_not_poison_channel_reservations() {
        let mut clock = WireClock::default();
        let spec = WireSpec {
            propagation_ms: 1,
            bandwidth_bytes_per_sec: Some(1000),
        };
        assert!(clock.reserve(0, 1, 0, 100, spec, 50).is_none());
        assert!(
            clock
                .reserve(
                    0,
                    1,
                    0,
                    1,
                    WireSpec {
                        bandwidth_bytes_per_sec: Some(0),
                        ..spec
                    },
                    50
                )
                .is_none()
        );
        assert!(
            clock
                .reserve(
                    0,
                    1,
                    0,
                    u64::MAX,
                    WireSpec {
                        bandwidth_bytes_per_sec: Some(1),
                        ..spec
                    },
                    u64::MAX
                )
                .is_none()
        );
        assert_eq!(
            clock.reserve(0, 1, 0, 1, spec, 50),
            Some(WireTiming {
                start_ms: 0,
                end_ms: 1,
                arrival_ms: 2
            })
        );
    }
    #[test]
    fn submillisecond_packets_round_up_and_propagation_does_not_block_next_send() {
        let mut clock = WireClock::default();
        let spec = WireSpec {
            propagation_ms: 7,
            bandwidth_bytes_per_sec: Some(3000),
        };
        assert_eq!(
            clock.reserve(0, 1, 0, 1, spec, 100),
            Some(WireTiming {
                start_ms: 0,
                end_ms: 1,
                arrival_ms: 8
            })
        );
        assert_eq!(
            clock.reserve(0, 1, 0, 0, spec, 100),
            Some(WireTiming {
                start_ms: 1,
                end_ms: 1,
                arrival_ms: 8
            })
        );
        let unbounded = WireSpec {
            propagation_ms: 10,
            bandwidth_bytes_per_sec: None,
        };
        assert_eq!(
            clock.reserve(2, 3, 0, 100, unbounded, 100),
            Some(WireTiming {
                start_ms: 0,
                end_ms: 0,
                arrival_ms: 10
            })
        );
        assert_eq!(
            clock.reserve(2, 3, 0, 100, unbounded, 100),
            Some(WireTiming {
                start_ms: 0,
                end_ms: 0,
                arrival_ms: 10
            })
        );
    }
}
