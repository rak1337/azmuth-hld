//! Bounded logical read-through contents. No values, physical fill traffic or durability are implied.
use schemars::JsonSchema;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Key = Option<String>;

/// Logical write-through cache population, separate from terminal write outcomes and read misses.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct WriteThroughMetrics {
    /// Successful write journeys that populated or refreshed a key.
    pub filled: u64,
    /// Write journeys whose fill awaits successful downstream completion.
    pub pending: u64,
    /// Successful writes whose cache fill was superseded or unavailable.
    pub discarded: u64,
    /// Cache fills abandoned by failed or hop-limited write journeys.
    pub abandoned: u64,
}

/// Accepted cache writes and the independently observed downstream origin jobs.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct WriteBackMetrics {
    /// Writes installed and acknowledged at cache processing completion.
    pub accepted: u64,
    /// Accepted writes whose downstream job has no terminal outcome.
    pub pending: u64,
    /// Accepted writes whose downstream job completed successfully.
    pub completed: u64,
    /// Accepted writes whose downstream job failed or was hop-limited.
    pub failed: u64,
}

/// Full-state evidence for a declared logical read-through cache.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, JsonSchema)]
pub struct CacheMetrics {
    /// Maximum resident logical keys.
    pub capacity_entries: u32,
    /// Write-back origin jobs; acceptance is not a durability guarantee.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub write_back: Option<WriteBackMetrics>,
    /// Logical write-through population when configured, independent of read-miss accounting.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub write_through: Option<WriteThroughMetrics>,
    /// Fixed lifetime from successful fill; absent means no expiration.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ttl_ms: Option<u64>,
    /// Keys whose fixed fill lifetime ended by the observation boundary.
    #[serde(default)]
    pub expired: u64,
    /// Resident keys at the observation boundary.
    pub entries: u32,
    /// Read lookups served from resident contents.
    pub hits: u64,
    /// Read lookups forwarded to the declared origin.
    pub misses: u64,
    /// Successful downstream read-miss journeys that installed or refreshed a key.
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
struct Entry {
    used: u64,
    expires: Option<u64>,
}

#[derive(Debug, Clone)]
pub(crate) struct Contents {
    metrics: CacheMetrics,
    clock: u64,
    entries: BTreeMap<Key, Entry>,
    lru: BTreeSet<(u64, Key)>,
    expiry: BTreeSet<(u64, Key)>,
    generations: BTreeMap<Key, u64>,
}
impl Contents {
    pub fn new(capacity: u32, ttl: Option<u64>, write_through: bool) -> Self {
        Self {
            metrics: CacheMetrics {
                capacity_entries: capacity,
                write_through: write_through.then(WriteThroughMetrics::default),
                ttl_ms: ttl,
                ..Default::default()
            },
            clock: 0,
            entries: BTreeMap::new(),
            lru: BTreeSet::new(),
            expiry: BTreeSet::new(),
            generations: BTreeMap::new(),
        }
    }
    pub fn with_write_back(mut self, enabled: bool) -> Self {
        self.metrics.write_back = enabled.then(WriteBackMetrics::default);
        self
    }
    pub fn accept_write_back(&mut self, key: Key, now: u64) {
        self.invalidate(&key, now);
        let generation = self.generation(&key);
        assert!(self.install(key, generation, true, now));
        let writes = self
            .metrics
            .write_back
            .as_mut()
            .expect("validated write-back");
        writes.accepted += 1;
        writes.pending += 1;
    }
    pub fn finish_write_back(&mut self, success: bool) {
        let writes = self
            .metrics
            .write_back
            .as_mut()
            .expect("validated write-back");
        writes.pending -= 1;
        if success {
            writes.completed += 1;
        } else {
            writes.failed += 1;
        }
    }
    pub fn generation(&self, key: &Key) -> u64 {
        self.generations.get(key).copied().unwrap_or(0)
    }
    fn remove(&mut self, key: &Key) -> bool {
        let Some(entry) = self.entries.remove(key) else {
            return false;
        };
        self.lru.remove(&(entry.used, key.clone()));
        if let Some(expiry) = entry.expires {
            self.expiry.remove(&(expiry, key.clone()));
        }
        true
    }
    fn expire(&mut self, now: u64) {
        while let Some((deadline, key)) = self.expiry.first().cloned() {
            if deadline > now {
                break;
            }
            self.remove(&key);
            self.metrics.expired += 1;
        }
    }
    fn touch(&mut self, key: Key) {
        self.clock += 1;
        let entry = self.entries.entry(key.clone()).or_insert(Entry {
            used: 0,
            expires: None,
        });
        self.lru.remove(&(entry.used, key.clone()));
        entry.used = self.clock;
        self.lru.insert((self.clock, key));
    }
    pub fn lookup(&mut self, key: &Key, now: u64) -> bool {
        self.expire(now);
        if self.entries.contains_key(key) {
            self.metrics.hits += 1;
            self.touch(key.clone());
            true
        } else {
            self.metrics.misses += 1;
            false
        }
    }
    pub fn invalidate(&mut self, key: &Key, now: u64) {
        self.expire(now);
        self.metrics.writes += 1;
        *self.generations.entry(key.clone()).or_default() += 1;
        if self.remove(key) {
            self.metrics.invalidations += 1;
        }
    }
    fn install(&mut self, key: Key, generation: u64, available: bool, now: u64) -> bool {
        self.expire(now);
        if !available || generation != self.generation(&key) {
            return false;
        }
        if !self.entries.contains_key(&key)
            && self.entries.len() >= self.metrics.capacity_entries as usize
        {
            let old = self
                .lru
                .first()
                .expect("full bounded cache has an LRU entry")
                .1
                .clone();
            self.remove(&old);
            self.metrics.evictions += 1;
        }
        self.touch(key.clone());
        if let Some(ttl) = self.metrics.ttl_ms {
            let deadline = now.saturating_add(ttl);
            if let Some(previous) = self
                .entries
                .get_mut(&key)
                .unwrap()
                .expires
                .replace(deadline)
            {
                self.expiry.remove(&(previous, key.clone()));
            }
            self.expiry.insert((deadline, key));
        }
        true
    }
    pub fn fill(&mut self, key: Key, generation: u64, available: bool, now: u64) {
        if self.install(key, generation, available, now) {
            self.metrics.fills += 1;
        } else {
            self.metrics.discarded_fills += 1;
        }
    }
    pub fn fill_write(&mut self, key: Key, generation: u64, available: bool, now: u64) {
        let filled = self.install(key, generation, available, now);
        let writes = self
            .metrics
            .write_through
            .as_mut()
            .expect("write-through was validated");
        if filled {
            writes.filled += 1;
        } else {
            writes.discarded += 1;
        }
    }
    pub fn abandon_write(&mut self) {
        self.metrics
            .write_through
            .as_mut()
            .expect("write-through was validated")
            .abandoned += 1;
    }
    pub fn abandon(&mut self) {
        self.metrics.abandoned_fills += 1;
    }
    pub fn report(&self, pending: u64, pending_writes: u64, now: u64) -> CacheMetrics {
        // Materialize expiration at the exact observation boundary even when no lookup followed it.
        // Read-only reports do not mutate snapshots or enqueue artificial traffic events.
        let expired = self
            .expiry
            .iter()
            .take_while(|(deadline, _)| *deadline <= now)
            .count() as u32;
        let mut metrics = self.metrics.clone();
        if let Some(writes) = metrics.write_through.as_mut() {
            writes.pending = pending_writes;
        }
        CacheMetrics {
            entries: self.entries.len() as u32 - expired,
            expired: self.metrics.expired + u64::from(expired),
            pending_fills: pending,
            ..metrics
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Contents;
    #[test]
    fn a_hit_refreshes_recency_and_only_the_least_recent_key_is_evicted() {
        let mut cache = Contents::new(2, None, false);
        let a = Some("A".into());
        let b = Some("B".into());
        let c = Some("C".into());
        cache.fill(a.clone(), 0, true, 0);
        cache.fill(b.clone(), 0, true, 0);
        assert!(cache.lookup(&a, 0));
        cache.fill(c.clone(), 0, true, 0);
        assert!(cache.lookup(&a, 0));
        assert!(cache.lookup(&c, 0));
        assert!(!cache.lookup(&b, 0));
        assert_eq!(
            (
                cache.report(0, 0, 0).entries,
                cache.report(0, 0, 0).evictions
            ),
            (2, 1)
        );
    }
    #[test]
    fn the_default_key_is_distinct_from_every_explicit_key() {
        let mut cache = Contents::new(2, None, false);
        cache.fill(None, 0, true, 0);
        cache.fill(Some("default".into()), 0, true, 0);
        cache.invalidate(&None, 0);
        assert!(!cache.lookup(&None, 0));
        assert!(cache.lookup(&Some("default".into()), 0));
        cache.fill(None, 0, true, 0);
        assert_eq!(cache.report(0, 0, 0).discarded_fills, 1);
    }
    #[test]
    fn ttl_expires_at_the_fill_deadline_without_sliding_on_hits_or_mutating_reports() {
        let mut cache = Contents::new(1, Some(10), false);
        let a = Some("A".into());
        cache.fill(a.clone(), 0, true, 5);
        assert!(cache.lookup(&a, 14));
        assert_eq!(
            (
                cache.report(0, 0, 15).entries,
                cache.report(0, 0, 15).expired
            ),
            (0, 1)
        );
        assert_eq!(cache.report(0, 0, 14).entries, 1);
        assert!(!cache.lookup(&a, 15));
        assert_eq!(cache.report(0, 0, 15).expired, 1);
        cache.fill(Some("B".into()), 0, true, 15);
        assert_eq!(cache.report(0, 0, 15).evictions, 0);
    }
    #[test]
    fn refreshed_fills_replace_old_expiry_and_removals_leave_no_expiry_ghosts() {
        let mut cache = Contents::new(1, Some(10), false);
        let a = Some("A".into());
        let b = Some("B".into());
        cache.fill(a.clone(), 0, true, 0);
        cache.fill(a.clone(), 0, true, 8);
        assert!(cache.lookup(&a, 10));
        cache.fill(b.clone(), 0, true, 11);
        cache.invalidate(&b, 12);
        assert_eq!(
            (
                cache.report(0, 0, 30).entries,
                cache.report(0, 0, 30).expired,
                cache.report(0, 0, 30).evictions,
                cache.report(0, 0, 30).invalidations
            ),
            (0, 0, 1, 1)
        );
    }
    #[test]
    fn expiry_continues_when_fills_are_unavailable() {
        let mut cache = Contents::new(2, Some(5), false);
        cache.fill(Some("A".into()), 0, true, 0);
        cache.fill(Some("B".into()), 0, false, 6);
        assert_eq!(
            (
                cache.report(0, 0, 6).expired,
                cache.report(0, 0, 6).entries,
                cache.report(0, 0, 6).discarded_fills
            ),
            (1, 0, 1)
        );
    }
}
