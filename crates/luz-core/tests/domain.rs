use luz_core::{capabilities, Scene};
#[test]
fn models_limit_controls() {
    assert!(!capabilities("yeelink.light.mono1").unwrap().rgb);
    assert_eq!(capabilities("yeelink.light.color2").unwrap().minimum, 2700);
    assert!(capabilities("unknown").is_err());
}
#[test]
fn scenes_reject_invalid_ranges() {
    let mut scene = Scene::defaults().remove(0);
    scene.brightness = 0;
    assert!(scene.validate().is_err());
}
