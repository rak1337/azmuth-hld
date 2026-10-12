//! Native transport parity probe for the browser build.
use std::io::{self, Read};
fn main() {
    let operation = std::env::args().nth(1).expect("operation");
    let mut body = String::new();
    io::stdin().read_to_string(&mut body).expect("stdin");
    let response = match operation.as_str() {
        "simulate" => serde_json::to_string(&azmuth_hld_engine::simulate::execute(body.as_bytes())),
        "capacity" => serde_json::to_string(&azmuth_hld_engine::capacity::execute(body.as_bytes())),
        _ => panic!("unknown operation"),
    };
    println!("{}", response.expect("JSON response"));
}
