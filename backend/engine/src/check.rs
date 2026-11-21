//! The CI check: run a committed design through the engine and judge the result against its targets.
//!
//! A check file is what the browser's "Download CI check" writes: `{ azmuth_check: 1, name, request,
//! targets }`. The request is the exact simulate request the browser would send, so the CI verdict and
//! the browser's are the same engine run on the same seed.

use serde::Deserialize;
use serde_json::Value;

/// Targets a check file states. A missing or null target is not checked.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Targets {
    /// End-to-end p99 must be at or under this, in milliseconds.
    pub p99_ms: Option<f64>,
    /// Turned-away arrivals must be at or under this, per thousand.
    pub max_error_permille: Option<f64>,
    /// Completed requests per second must be at least this.
    pub min_throughput_per_s: Option<f64>,
}

#[derive(Deserialize)]
struct CheckFile {
    azmuth_check: u32,
    #[serde(default)]
    name: Option<String>,
    request: Value,
    #[serde(default)]
    targets: Targets,
}

/// One judged target.
#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    /// What is measured.
    pub label: &'static str,
    /// The target, as text.
    pub wanted: String,
    /// What the run reported, as text.
    pub actual: String,
    /// Whether it passed; `None` when the run reports nothing to judge it by.
    pub pass: Option<bool>,
}

/// The result of one check file.
#[derive(Debug, Clone)]
pub struct Verdict {
    /// The design's name from the file.
    pub name: String,
    /// One row per stated target.
    pub rows: Vec<Row>,
}

impl Verdict {
    /// True only when every stated target was judged and passed.
    #[must_use]
    pub fn passed(&self) -> bool {
        !self.rows.is_empty() && self.rows.iter().all(|row| row.pass == Some(true))
    }
}

/// Runs a check file. An error means the file could not be read or the engine refused the request.
///
/// # Errors
/// When the file is not a check file, states no targets, or the engine refuses the request.
pub fn run(file: &[u8]) -> Result<Verdict, String> {
    let file: CheckFile =
        serde_json::from_slice(file).map_err(|error| format!("not a check file: {error}"))?;
    if file.azmuth_check != 1 {
        return Err(format!(
            "unsupported check file version {}",
            file.azmuth_check
        ));
    }
    let targets = file.targets;
    if targets.p99_ms.is_none()
        && targets.max_error_permille.is_none()
        && targets.min_throughput_per_s.is_none()
    {
        return Err("the file states no targets".to_owned());
    }
    let body = serde_json::to_vec(&file.request).map_err(|error| error.to_string())?;
    let response =
        serde_json::to_value(crate::simulate::execute(&body)).map_err(|error| error.to_string())?;
    if response["outcome"] != "completed" {
        let message = response["refusal"]["message"]
            .as_str()
            .unwrap_or("no reason given");
        return Err(format!(
            "the engine refused the request ({}): {message}",
            response["outcome"]
        ));
    }
    let report = &response["result"];
    let name = file
        .name
        .or_else(|| {
            file.request["graph"]["graph_id"]
                .as_str()
                .map(str::to_owned)
        })
        .unwrap_or_else(|| "design".to_owned());
    Ok(Verdict {
        name,
        rows: judge(report, &targets),
    })
}

/// A nearest-rank p99 from fewer samples than this is the slowest request, so it is not judged.
pub const MIN_SAMPLES_P99: f64 = 100.0;

/// A share per thousand as a percentage; a small nonzero share keeps two significant digits.
fn share(permille: f64) -> String {
    let percent = permille / 10.0;
    if percent == 0.0 {
        "0%".to_owned()
    } else if percent < 0.1 {
        let digits = (-percent.log10().floor()) as usize + 1;
        format!("{percent:.digits$}%")
    } else {
        format!("{percent:.1}%")
    }
}

/// Judges one report against targets, with the same arithmetic as the browser's review.
#[must_use]
pub fn judge(report: &Value, targets: &Targets) -> Vec<Row> {
    let network = &report["network"];
    let count = |key: &str| network[key].as_f64().unwrap_or(0.0);
    let duration_ms = report["model"]["run"]["duration_ms"]
        .as_f64()
        .unwrap_or(0.0);
    let latency = &network["end_to_end_latency"];
    let available = latency["status"] == "available";
    let p99 = if available {
        latency["p99_ms"].as_f64()
    } else {
        None
    };
    let samples = if available {
        latency["count"].as_f64().unwrap_or(0.0)
    } else {
        0.0
    };
    let arrivals = count("ingress_arrivals");
    let rejected = count("rejected");
    // Unrounded: one turned away in three thousand is not 0%.
    let error_permille = (arrivals > 0.0).then(|| rejected * 1000.0 / arrivals);
    let throughput = if duration_ms > 0.0 {
        count("completed") * 1000.0 / duration_ms
    } else {
        0.0
    };

    let mut rows = Vec::new();
    if let Some(limit) = targets.p99_ms {
        let few = p99.is_some() && samples < MIN_SAMPLES_P99;
        rows.push(Row {
            label: "p99 latency",
            wanted: format!("<= {limit} ms"),
            actual: match p99 {
                None => "no completed requests".to_owned(),
                Some(value) if few => {
                    format!("{value} ms from only {samples} requests (needs {MIN_SAMPLES_P99})")
                }
                Some(value) => format!("{value} ms (n = {samples})"),
            },
            pass: p99.filter(|_| !few).map(|value| value <= limit),
        });
    }
    if let Some(limit) = targets.max_error_permille {
        rows.push(Row {
            label: "turned away",
            wanted: format!("<= {}%", limit / 10.0),
            actual: error_permille.map_or_else(
                || "no arrivals".to_owned(),
                |value| format!("{} ({rejected} of {arrivals})", share(value)),
            ),
            pass: error_permille.map(|value| value <= limit),
        });
    }
    if let Some(limit) = targets.min_throughput_per_s {
        rows.push(Row {
            label: "throughput",
            wanted: format!(">= {limit}/s"),
            actual: format!("{throughput:.1}/s"),
            pass: Some(throughput >= limit),
        });
    }
    if !rows.is_empty() {
        // Requests still in the system at the end: a design that keeps up holds about its throughput
        // times its latency in flight (Little's law), allowed here at p99. More is a growing queue whose
        // requests no percentile or turned-away share counted.
        let unfinished = count("in_system");
        let limit = (throughput * p99.unwrap_or(0.0) / 1000.0).ceil().max(1.0);
        rows.push(Row {
            label: "keeps up",
            wanted: format!("<= {limit} unfinished at the end"),
            actual: format!("{unfinished} unfinished"),
            pass: Some(unfinished <= limit),
        });
        if let Some(why) = early_stop(report, duration_ms) {
            // A run the engine cut short measured only part of its window, so no row above speaks for it.
            rows.push(Row {
                label: "ran to the end",
                wanted: format!("the whole {:.1} s", duration_ms / 1000.0),
                actual: why,
                pass: None,
            });
        }
    }
    rows
}

/// Why a run covers less than its declared window, as the browser's review words it.
fn early_stop(report: &Value, duration_ms: f64) -> Option<String> {
    let stop = report["stop"].as_str()?;
    let covered_ms = report["covered_ms"].as_f64().unwrap_or(0.0);
    let why = match stop {
        "drained" | "duration_reached" => return None,
        "time_budget_exhausted" if covered_ms >= duration_ms => return None,
        "event_budget_exhausted" => "the event budget ran out",
        "time_budget_exhausted" => "the simulated-time budget ran out",
        "cancelled" => "it was cancelled",
        "bounded" => "it reached the engine's work limit",
        other => other,
    };
    Some(format!(
        "stopped at {:.1} s of {:.1} s because {why}",
        covered_ms / 1000.0,
        duration_ms / 1000.0
    ))
}
