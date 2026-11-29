use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyIvInit};
use luz_core::{
    controller::{Action, Controller},
    *,
};
use md5::{Digest, Md5};
use serde_json::{json, Value};
use std::{
    net::UdpSocket,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
fn request(bytes: &[u8]) -> Value {
    let token = [0x11; 16];
    let key: [u8; 16] = Md5::digest(token).into();
    let mut h = Md5::new();
    h.update(key);
    h.update(token);
    let iv: [u8; 16] = h.finalize().into();
    let clear = cbc::Decryptor::<aes::Aes128>::new(&key.into(), &iv.into())
        .decrypt_padded_vec_mut::<Pkcs7>(&bytes[32..])
        .unwrap();
    serde_json::from_slice(clear.strip_suffix(&[0]).unwrap_or(&clear)).unwrap()
}
#[test]
fn loopback_authentication_confirmation_and_cancellation() {
    let socket = UdpSocket::bind("127.0.0.1:54321").unwrap();
    socket
        .set_read_timeout(Some(Duration::from_millis(100)))
        .unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let stopped = stop.clone();
    let reads = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let read_count = reads.clone();
    let invalid_effects = Arc::new(AtomicBool::new(false));
    let invalid = invalid_effects.clone();
    let worker = std::thread::spawn(move || {
        let mut timestamp = 100u32;
        let mut bytes = [0; 4097];
        while !stopped.load(Ordering::SeqCst) {
            let Ok((n, peer)) = socket.recv_from(&mut bytes) else {
                continue;
            };
            if n == 32 {
                let mut reply = [0u8; 32];
                reply[..4].copy_from_slice(&[0x21, 0x31, 0, 32]);
                reply[8..12].copy_from_slice(&42u32.to_be_bytes());
                reply[12..16].copy_from_slice(&timestamp.to_be_bytes());
                socket.send_to(&reply, peer).unwrap();
                continue;
            }
            let message = request(&bytes[..n]);
            let id = message["id"].as_u64().unwrap() as u32;
            let result = match message["method"].as_str().unwrap() {
                "miIO.info" => json!({"model":"yeelink.light.color5","mac":"aa:bb:cc:dd:ee:ff"}),
                "get_prop" => {
                    read_count.fetch_add(1, Ordering::SeqCst);
                    if invalid.load(Ordering::SeqCst) {
                        json!(["on", 50, 2, 4000, 0, 0, 0])
                    } else {
                        json!(["on", 50, 2, 4000, 0, 0, 0, 0, 0])
                    }
                }
                "set_bright" | "set_power" | "stop_cf" | "cron_del" => json!(["ok"]),
                _ => panic!("Unexpected command"),
            };
            timestamp += 1;
            let reply = miio::encode(
                &[0x11; 16],
                42,
                timestamp,
                &json!({"id":id,"result":result}),
            )
            .unwrap();
            let attacker = UdpSocket::bind("127.0.0.1:0").unwrap();
            attacker.send_to(b"forged response", peer).unwrap();
            socket.send_to(&reply, peer).unwrap();
        }
    });
    let temp = tempfile::tempdir().unwrap();
    let store = Store::new(temp.path().to_owned());
    let controller = Controller {
        store: store.clone(),
    };
    let token = "11111111111111111111111111111111";
    let p = controller
        .connect("127.0.0.1", token, "Test", "Lab")
        .unwrap();
    assert_eq!(p.mac, "AABBCCDDEEFF");
    assert_eq!(p.device_id.as_deref(), Some("0000002a"));
    let result = controller.group(std::slice::from_ref(&p), &Action::Brightness(85));
    assert_eq!(result[0].status.as_ref().unwrap().brightness, 50);
    assert!(result[0].error.as_ref().unwrap().contains("confirm"));
    assert_eq!(
        controller
            .execute(&p, &Action::Status, Duration::from_secs(2))
            .unwrap()
            .brightness,
        50
    );
    let cancelled = AtomicBool::new(true);
    let other = tempfile::tempdir().unwrap();
    let other_store = Store::new(other.path().to_owned());
    assert!(Controller {
        store: other_store.clone()
    }
    .connect_with_cancel("127.0.0.1", token, "Test", "", Some(&cancelled))
    .is_err());
    assert!(other_store.profiles().unwrap().devices.is_empty());
    let before_relative = reads.load(Ordering::SeqCst);
    let relative = controller.group(std::slice::from_ref(&p), &Action::RelativeBrightness(10));
    assert!(matches!(relative[0].retry, Some(Action::Brightness(60))));
    assert_eq!(
        reads.load(Ordering::SeqCst) - before_relative,
        2,
        "relative must read initial+confirmation only"
    );
    let toggle = controller.group(std::slice::from_ref(&p), &Action::Toggle);
    assert!(matches!(toggle[0].retry, Some(Action::Power(false))));
    invalid_effects.store(true, Ordering::SeqCst);
    for action in [Action::Flow(String::new()), Action::Timer(0)] {
        let result = controller.group(std::slice::from_ref(&p), &action);
        assert!(result[0].error.is_some());
        assert!(result[0].status.is_none());
    }
    stop.store(true, Ordering::SeqCst);
    worker.join().unwrap();
}
