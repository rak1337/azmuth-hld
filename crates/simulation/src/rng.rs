//! Seeded pseudo-random numbers with an explicit, reproducible algorithm.
//!
//! The generator is SplitMix64 as published by Steele et al. and used widely as a splittable seed
//! expander. It is **not** a cryptographic generator and must never be used for secrets. Its whole state
//! is a single `u64`, so a snapshot restores the exact stream.

/// SplitMix64 generator state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    /// Algorithm identifier recorded with every run.
    pub const ALGORITHM: &'static str = "splitmix64";

    /// Creates a generator from an explicit seed.
    pub const fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    /// Returns the current state so a run can be snapshotted and replayed.
    pub const fn state(self) -> u64 {
        self.state
    }

    /// Produces the next 64-bit value.
    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Produces a value in the inclusive range `[min, max]`.
    ///
    /// # Panics
    ///
    /// Panics when `min > max`.
    ///
    /// The reduction uses the remainder, so values are very slightly biased towards the low end of the
    /// range. The bias is bounded by `span / 2^64`; it is documented rather than hidden and is acceptable
    /// for integer jitter in this spike. Rejection sampling is deliberately left for a later task.
    pub fn range_inclusive(&mut self, min: u64, max: u64) -> u64 {
        assert!(min <= max, "range_inclusive requires min <= max");
        // `max - min` cannot overflow because `min <= max`. Computing the span this way, rather than
        // `max - min + 1`, keeps a full-range request (`0, u64::MAX`) from overflowing before the
        // full-range case can be recognised.
        let span = max - min;
        if span == u64::MAX {
            // The entire u64 range was requested, so every draw is already in range.
            return self.next_u64();
        }
        min + (self.next_u64() % (span + 1))
    }
}

#[cfg(test)]
mod tests {
    use super::SplitMix64;

    #[test]
    fn same_seed_produces_the_same_stream() {
        let mut first = SplitMix64::new(42);
        let mut second = SplitMix64::new(42);
        for _ in 0..64 {
            assert_eq!(first.next_u64(), second.next_u64());
        }
    }

    #[test]
    fn different_seeds_diverge() {
        let mut first = SplitMix64::new(1);
        let mut second = SplitMix64::new(2);
        let left: Vec<u64> = (0..8).map(|_| first.next_u64()).collect();
        let right: Vec<u64> = (0..8).map(|_| second.next_u64()).collect();
        assert_ne!(left, right);
    }

    #[test]
    fn range_stays_inside_its_bounds() {
        let mut generator = SplitMix64::new(7);
        for _ in 0..1_000 {
            let value = generator.range_inclusive(5, 9);
            assert!((5..=9).contains(&value), "value {value} escaped the range");
        }
    }

    #[test]
    fn single_value_range_is_exact() {
        let mut generator = SplitMix64::new(11);
        for _ in 0..8 {
            assert_eq!(generator.range_inclusive(42, 42), 42);
        }
    }

    #[test]
    fn full_u64_range_does_not_overflow() {
        // `max - min + 1` overflows here; the span must be computed without that addition.
        let mut generator = SplitMix64::new(13);
        for _ in 0..8 {
            let _ = generator.range_inclusive(0, u64::MAX);
        }
    }

    #[test]
    fn near_maximum_range_does_not_overflow() {
        let mut generator = SplitMix64::new(17);
        let low = u64::MAX - 3;
        for _ in 0..64 {
            let value = generator.range_inclusive(low, u64::MAX);
            assert!(value >= low, "value {value} escaped the range");
        }
    }

    #[test]
    fn state_can_be_restored_for_replay() {
        let mut generator = SplitMix64::new(99);
        let _ = generator.next_u64();
        let saved = generator.state();
        let expected: Vec<u64> = (0..8).map(|_| generator.next_u64()).collect();

        let mut restored = SplitMix64::new(saved);
        let replayed: Vec<u64> = (0..8).map(|_| restored.next_u64()).collect();
        assert_eq!(expected, replayed);
    }
}
