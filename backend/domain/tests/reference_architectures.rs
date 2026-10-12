//! Every shipped teaching architecture must remain a valid System Graph after vocabulary changes.

use std::fs;
use std::path::PathBuf;

use azmuth_hld_domain::{Graph, validate};

#[test]
fn all_reference_architectures_validate() {
    let directory = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join("shared")
        .join("examples");
    let mut paths: Vec<_> = fs::read_dir(&directory)
        .expect("architecture directory exists")
        .map(|entry| entry.expect("directory entry reads").path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    paths.sort();
    assert_eq!(
        paths.len(),
        6,
        "the six reference architectures are present"
    );
    for path in paths {
        let text = fs::read_to_string(&path).expect("architecture reads");
        let graph: Graph = serde_json::from_str(&text)
            .unwrap_or_else(|error| panic!("{} does not parse: {error}", path.display()));
        validate(graph)
            .unwrap_or_else(|errors| panic!("{} is invalid: {errors:?}", path.display()));
    }
}
