//! QA only. Creates new synthetic TEMP state and loopback bulbs; never discovers LAN.
#[path = "../tests/support/miio-fixture.rs"]
mod fixture;
use luz_core::{controller::Controller, Store};
use std::{path::PathBuf, time::Duration};
fn main() {
    let directory = PathBuf::from(
        std::env::args()
            .nth(1)
            .expect("pass a NEW absolute directory beneath TEMP"),
    );
    assert!(
        directory.is_absolute() && !directory.exists(),
        "state must be a NEW absolute directory"
    );
    let parent = directory.parent().unwrap().canonicalize().unwrap();
    let temp = std::env::temp_dir().canonicalize().unwrap();
    assert!(parent.starts_with(&temp), "QA state must stay beneath TEMP");
    std::fs::create_dir(&directory).unwrap();
    let store = Store::new(directory.clone());
    let rgb = fixture::Bulb::start("127.0.0.1", 42, false, Duration::from_millis(100));
    let mono = fixture::Bulb::start("127.0.0.2", 43, true, Duration::from_millis(100));
    assert!(!rgb.truncated.load(std::sync::atomic::Ordering::SeqCst));
    let controller = Controller { store };
    controller
        .connect(
            "127.0.0.1",
            "11111111111111111111111111111111",
            "QA RGB",
            "Lab",
        )
        .unwrap();
    controller
        .connect(
            "127.0.0.2",
            "22222222222222222222222222222222",
            "QA Mono",
            "Lab",
        )
        .unwrap();
    println!(
        "READY synthetic state={} loopback=127.0.0.1/127.0.0.2; press Enter to stop",
        directory.display()
    );
    let mut line = String::new();
    let _ = std::io::stdin().read_line(&mut line);
    println!(
        "get_prop RGB={} mono={}",
        rgb.reads.load(std::sync::atomic::Ordering::SeqCst),
        mono.reads.load(std::sync::atomic::Ordering::SeqCst)
    );
}
