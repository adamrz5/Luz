//! Explicit manual smoke only: requests an anonymous QR, cancels immediately, never prints it.
use luz_core::cloud::{Event, Session};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
fn main() {
    assert!(
        std::env::args().any(|arg| arg == "--request-anonymous-qr"),
        "explicit flag required; makes HTTPS requests to Xiaomi"
    );
    let cancelled = Arc::new(AtomicBool::new(false));
    let flag = cancelled.clone();
    let result = Session::new(cancelled).and_then(|session| {
        session.scan("de", move |event| {
            if let Event::Qr(data) = event {
                println!(
                    "Anonymous QR received: {} bytes; cancelling without approval",
                    data.len()
                );
                flag.store(true, Ordering::SeqCst);
            }
        })
    });
    match result {
        Ok(devices) => println!("Ended without login: {} devices", devices.len()),
        Err(error) => println!("Stopped: {error}"),
    }
}
