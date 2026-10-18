//! Bounded logical read-through contents. No values, physical fill traffic or durability are implied.
use schemars::JsonSchema;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Key = Option<String>;

/// Full-state evidence for a declared logical read-through cache.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct CacheMetrics {
    /// Maximum resident logical keys.
    pub capacity_entries: u32,
    /// Resident keys at the observation boundary.
    pub entries: u32,
    /// Read lookups served from resident contents.
    pub hits: u64,
    /// Read lookups forwarded to the declared origin.
    pub misses: u64,
    /// Successful downstream journeys that installed or refreshed a key.
    pub fills: u64,
    /// Resident keys removed by LRU replacement.
    pub evictions: u64,
    /// Participating write lookups, including writes to a key not currently cached.
    pub writes: u64,
    /// Cached keys actually removed by participating writes.
    pub invalidations: u64,
    /// Fills discarded because a participating write intervened or the cache was unavailable.
    pub discarded_fills: u64,
    /// Misses whose journey has not ended successfully or failed at the observation boundary.
    pub pending_fills: u64,
    /// Misses abandoned by failed or hop-limited downstream journeys.
    pub abandoned_fills: u64,
}

#[derive(Debug, Clone)]
pub(crate) struct Contents {
    metrics: CacheMetrics,
    clock: u64,
    entries: BTreeMap<Key, u64>,
    lru: BTreeSet<(u64, Key)>,
    generations: BTreeMap<Key, u64>,
}
impl Contents {
    pub fn new(capacity: u32) -> Self {
        Self {
            metrics: CacheMetrics {
                capacity_entries: capacity,
                ..Default::default()
            },
            clock: 0,
            entries: BTreeMap::new(),
            lru: BTreeSet::new(),
            generations: BTreeMap::new(),
        }
    }
    pub fn generation(&self, key: &Key) -> u64 {
        self.generations.get(key).copied().unwrap_or(0)
    }
    fn touch(&mut self, key: Key) {
        self.clock += 1;
        if let Some(previous) = self.entries.insert(key.clone(), self.clock) {
            self.lru.remove(&(previous, key.clone()));
        }
        self.lru.insert((self.clock, key));
    }
    pub fn lookup(&mut self, key: &Key) -> bool {
        if self.entries.contains_key(key) {
            self.metrics.hits += 1;
            self.touch(key.clone());
            true
        } else {
            self.metrics.misses += 1;
            false
        }
    }
    pub fn invalidate(&mut self, key: &Key) {
        self.metrics.writes += 1;
        *self.generations.entry(key.clone()).or_default() += 1;
        if let Some(previous) = self.entries.remove(key) {
            self.lru.remove(&(previous, key.clone()));
            self.metrics.invalidations += 1;
        }
    }
    pub fn fill(&mut self, key: Key, generation: u64, available: bool) {
        if !available || generation != self.generation(&key) {
            self.metrics.discarded_fills += 1;
            return;
        }
        if !self.entries.contains_key(&key)
            && self.entries.len() >= self.metrics.capacity_entries as usize
        {
            let (_, old) = self
                .lru
                .pop_first()
                .expect("full bounded cache has an LRU entry");
            self.entries.remove(&old);
            self.metrics.evictions += 1;
        }
        self.touch(key);
        self.metrics.fills += 1;
    }
    pub fn abandon(&mut self) {
        self.metrics.abandoned_fills += 1;
    }
    pub fn report(&self, pending: u64) -> CacheMetrics {
        CacheMetrics {
            entries: self.entries.len() as u32,
            pending_fills: pending,
            ..self.metrics.clone()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Contents;
    #[test]
    fn a_hit_refreshes_recency_and_only_the_least_recent_key_is_evicted() {
        let mut cache = Contents::new(2);
        let a = Some("A".into());
        let b = Some("B".into());
        let c = Some("C".into());
        cache.fill(a.clone(), 0, true);
        cache.fill(b.clone(), 0, true);
        assert!(cache.lookup(&a));
        cache.fill(c.clone(), 0, true);
        assert!(cache.lookup(&a));
        assert!(cache.lookup(&c));
        assert!(!cache.lookup(&b));
        assert_eq!((cache.report(0).entries, cache.report(0).evictions), (2, 1));
    }
    #[test]
    fn the_default_key_is_distinct_from_every_explicit_key() {
        let mut cache = Contents::new(2);
        cache.fill(None, 0, true);
        cache.fill(Some("default".into()), 0, true);
        cache.invalidate(&None);
        assert!(!cache.lookup(&None));
        assert!(cache.lookup(&Some("default".into())));
        cache.fill(None, 0, true);
        assert_eq!(cache.report(0).discarded_fills, 1);
    }
}
