#[path = "support/miio-fixture.rs"]
mod fixture;
use luz_core::{
    controller::{Action, Controller},
    Store,
};
use std::{
    sync::atomic::Ordering,
    time::{Duration, Instant},
};
#[test]
fn relative_loopback_uses_two_reads_preserves_modes_and_saturation() {
    let bulb = fixture::Bulb::start("127.0.0.3", 42, false, Duration::from_millis(100));
    let temp = tempfile::tempdir().unwrap();
    let controller = Controller {
        store: Store::new(temp.path().into()),
    };
    let p = controller
        .connect(
            "127.0.0.3",
            "11111111111111111111111111111111",
            "Synthetic",
            "",
        )
        .unwrap();
    controller
        .execute(&p, &Action::Brightness(95), Duration::from_secs(3))
        .unwrap();
    let before = bulb.reads.load(Ordering::SeqCst);
    let start = Instant::now();
    let status = controller
        .execute(
            &p,
            &Action::RelativeBrightnessSteps(vec![10, -10]),
            Duration::from_secs(3),
        )
        .unwrap();
    assert_eq!(status.brightness, 90);
    assert_eq!(bulb.reads.load(Ordering::SeqCst) - before, 2);
    println!(
        "relative_fixture delay=100ms reads=2 elapsed={:?}",
        start.elapsed()
    );
    controller
        .execute(&p, &Action::Color([0, 255, 0]), Duration::from_secs(3))
        .unwrap();
    let before = bulb.reads.load(Ordering::SeqCst);
    let status = controller
        .execute(&p, &Action::RelativeWhite(250), Duration::from_secs(3))
        .unwrap();
    assert_eq!(status.color_temp, Some(4250));
    assert_eq!(bulb.reads.load(Ordering::SeqCst) - before, 2);
}

#[test]
fn incomplete_readback_never_confirms_brightness_one() {
    let bulb = fixture::Bulb::start("127.0.0.4", 42, false, Duration::ZERO);
    let directory = tempfile::tempdir().unwrap();
    let controller = Controller {
        store: Store::new(directory.path().into()),
    };
    let p = controller
        .connect(
            "127.0.0.4",
            "11111111111111111111111111111111",
            "Readback",
            "",
        )
        .unwrap();
    bulb.truncated.store(true, Ordering::SeqCst);
    assert!(
        controller
            .execute(&p, &Action::Brightness(1), Duration::from_secs(2))
            .is_err(),
        "missing brightness must not default to a successful confirmation of one"
    );
}
