//! `azmuth-check FILE...` runs each Azmuth CI check file through the engine and judges its targets.
//!
//! Exit status: 0 when every target in every file passes, 1 when any target fails or cannot be judged,
//! 2 when a file cannot be read or the engine refuses its request.

use std::process::ExitCode;

use azmuth_hld_engine::check;

fn main() -> ExitCode {
    let paths: Vec<String> = std::env::args().skip(1).collect();
    if paths.is_empty() {
        eprintln!("usage: azmuth-check FILE.azmuth-check.json...");
        return ExitCode::from(2);
    }
    let mut status = 0u8;
    for path in &paths {
        let verdict = std::fs::read(path)
            .map_err(|error| error.to_string())
            .and_then(|bytes| check::run(&bytes));
        match verdict {
            Err(message) => {
                eprintln!("{path}: {message}");
                status = 2;
            }
            Ok(verdict) => {
                println!("{} ({path})", verdict.name);
                for row in &verdict.rows {
                    let mark = match row.pass {
                        Some(true) => "pass",
                        Some(false) => "FAIL",
                        None => "n/a ",
                    };
                    println!(
                        "  {mark}  {:<12} wanted {:<12} got {}",
                        row.label, row.wanted, row.actual
                    );
                }
                if !verdict.passed() {
                    status = status.max(1);
                }
            }
        }
    }
    ExitCode::from(status)
}
