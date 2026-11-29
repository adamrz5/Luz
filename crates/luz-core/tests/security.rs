use luz_core::*;
use serde_json::json;
use std::io::Read;
#[test]
fn write_rejects_257_preserving_previous_bytes() {
    let d = tempfile::tempdir().unwrap();
    let store = Store::new(d.path().into());
    let devices = (0..256)
        .map(|i| {
            Profile::new(
                "127.0.0.1",
                &format!("AABBCCDD{:04X}", i),
                "yeelink.light.color5",
            )
            .unwrap()
        })
        .collect::<Vec<_>>();
    let mut profiles = Profiles {
        active: devices[0].mac.clone(),
        devices,
    };
    store.write_profiles(&profiles).unwrap();
    assert_eq!(store.profiles().unwrap().devices.len(), 256);
    let before = std::fs::read(d.path().join("bombilla.json")).unwrap();
    profiles
        .devices
        .push(Profile::new("127.0.0.1", "AABBCCDDFFFF", "yeelink.light.color5").unwrap());
    assert!(store.write_profiles(&profiles).is_err());
    assert_eq!(
        before,
        std::fs::read(d.path().join("bombilla.json")).unwrap()
    );
    profiles.devices.pop();
    profiles.devices[1].mac = "aa:bb:cc:dd:00:00".into();
    assert!(store.write_profiles(&profiles).is_err());
    profiles.devices.pop();
    profiles.active = "AABBCCDDEEFF".into();
    assert!(store.write_profiles(&profiles).is_err());
    profiles.devices.clear();
    assert!(store.write_profiles(&profiles).is_err());
    store.write_profiles(&Profiles::default()).unwrap();
    assert!(store.profiles().unwrap().devices.is_empty());
}
#[test]
fn packet_authentication_and_replay() {
    let token = [0x11; 16];
    let packet = miio::encode(&token, 42, 100, &json!({"id":7,"result":["on"]})).unwrap();
    assert_eq!(
        miio::decode(&token, &packet, 42, 7, 99).unwrap()["result"][0],
        "on"
    );
    assert!(miio::decode(&token, &packet, 42, 7, 101).is_err());
    assert!(miio::decode(&token, &packet, 43, 7, 99).is_err());
    assert!(miio::decode(&token, &packet, 42, 8, 99).is_err());
    let mut bad = packet.clone();
    bad[20] ^= 1;
    assert!(miio::decode(&token, &bad, 42, 7, 99).is_err());
    assert!(miio::decode(&[0; 16], &packet, 42, 7, 99).is_err());
}
#[test]
fn contextual_credentials_and_atomic_profiles() {
    let d = tempfile::tempdir().unwrap();
    let store = Store::new(d.path().to_owned());
    let mut p = Profile::new("192.168.1.2", "AA:BB:CC:DD:EE:FF", "yeelink.light.color5").unwrap();
    store
        .save_device(&mut p, "0123456789abcdef0123456789abcdef")
        .unwrap();
    assert_eq!(
        store.token(&p).unwrap().as_str(),
        "0123456789abcdef0123456789abcdef"
    );
    p.mac = "AABBCCDDEE00".into();
    assert!(store.token(&p).is_err());
    assert_eq!(store.profiles().unwrap().devices.len(), 1);
    std::fs::write(d.path().join("bombilla.json"), "{").unwrap();
    assert!(store.profiles().is_err());
}
#[test]
fn secure_cloud_url_and_rc4_vectors() {
    assert!(cloud::check_url("https://account.xiaomi.com/path").is_ok());
    for url in [
        "http://mi.com",
        "https://mi.com.evil.com",
        "https://u@mi.com",
        "https://mi.com:444",
    ] {
        assert!(cloud::check_url(url).is_err());
    }
    let key = b"synthetic test key";
    let text = b"hello Xiaomi";
    assert_eq!(
        cloud::rc4(key, &cloud::rc4(key, text).unwrap()).unwrap(),
        text
    );
}
#[test]
fn legacy_preferences_and_normalized_entropy() {
    use luz_core::*;
    let d = tempfile::tempdir().unwrap();
    let store = Store::new(d.path().into());
    std::fs::write(d.path().join("preferencias.ini"),"[General]\ntheme=light\nlanguage=en\ntray=false\nbrightness_step=15\nhotkey\\0=Ctrl+Alt+F1\nhotkeys_schema=2\n").unwrap();
    let p = store.preferences().unwrap();
    assert!(p.light);
    assert!(!p.close_to_tray);
    assert_eq!(p.brightness_step, 15);
    assert_eq!(p.shortcuts[0], "Ctrl+Alt+F1");
    let p = Profile::new("192.168.1.2", "aa:bb:cc:dd:ee:ff", "yeelink.light.color5").unwrap();
    let mut raw = p.clone();
    raw.mac = "aa:bb:cc:dd:ee:ff".into();
    assert_eq!(p.context(), raw.context());
}
#[test]
fn shortcuts_are_validated_semantically() {
    let mut p = luz_core::Preferences::default();
    p.shortcuts[0] = "Ctrl+Alt+Delete".into();
    assert!(p.validate().is_err());
    p.shortcuts[0] = "Alt+Ctrl+F6".into();
    assert!(p.validate().is_err());
}
#[test]
fn independent_crypto_vectors() {
    use luz_core::*;
    let packet=hex::decode("21310040000000000000002a00000064466f9cee073cc538663590f08255d44931ca892d3764283866281dfacfca29c4e16b982cfce5068f5b41d8f2a2e249bb").unwrap();
    assert_eq!(
        miio::decode(&[0x11; 16], &packet, 42, 7, 99).unwrap()["result"][0],
        "on"
    );
    assert_eq!(
        hex::encode(cloud::rc4(b"synthetic test key", b"hello Xiaomi").unwrap()),
        "e1d8433c8bf2aabf31fe65cc"
    );
}
#[test]
fn xiaomi_signature_matches_original_extractor() {
    let fields = luz_core::cloud::encrypted_fields(
        "/v2/homeroom/gethome",
        "{\"fg\":true}",
        "AAECAwQFBgcICQoLDA0ODw==",
        "AAECAwQFBgcICQoL",
    )
    .unwrap();
    let fields = fields
        .into_iter()
        .collect::<std::collections::HashMap<_, _>>();
    assert_eq!(fields["data"], "Gjc/3IuLWyqMROk=");
    assert_eq!(
        fields["rc4_hash__"],
        "SmwjlND/eBaeZd3V/SqlVc8qGOI/gWqJe9xUQA=="
    );
    assert_eq!(fields["signature"], "ffg+bKpcbPFXUXDGzMYCgBcZfac=");
}
#[test]
fn cancelled_cloud_never_makes_request() {
    use std::sync::{atomic::AtomicBool, Arc};
    let session = luz_core::cloud::Session::new(Arc::new(AtomicBool::new(true))).unwrap();
    assert_eq!(
        session
            .scan("de", |_| panic!("No event after cancellation"))
            .err()
            .unwrap(),
        "Cancelado"
    );
    assert!(session.scan("invalid", |_| panic!()).is_err());
}
#[test]
fn qsettings_sections_and_shortcut_schema() {
    let d = tempfile::tempdir().unwrap();
    let store = luz_core::Store::new(d.path().into());
    std::fs::write(d.path().join("preferencias.ini"),"[hotkey]\n0=Ctrl+Alt+F1\n1=\n\n[General]\nhotkey_schema=2\ntheme=light\ninicio_windows=true\ntray=false\nbrightness_step=15\n").unwrap();
    let p = store.preferences().unwrap();
    assert_eq!(p.shortcuts[0], "Ctrl+Alt+F1");
    assert_eq!(p.shortcuts[1], "");
    assert!(p.startup);
    std::fs::write(d.path().join("preferencias.ini"),"[hotkey]\n0=Ctrl+Alt+Shift+L\n1=Ctrl+Alt+Shift+1\n2=Ctrl+Alt+Shift+2\n3=Ctrl+Alt+Shift+3\n4=Ctrl+Alt+Num8\n5=Ctrl+Alt+Num2\n6=Ctrl+Alt+Num6\n7=Ctrl+Alt+Num4\n").unwrap();
    let p = store.preferences().unwrap();
    assert_eq!(p.shortcuts, luz_core::Preferences::default().shortcuts);
}
#[test]
fn outgoing_miio_payload_has_terminator() {
    use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyIvInit};
    use md5::{Digest, Md5};
    let token = [0x11; 16];
    let key: [u8; 16] = Md5::digest(token).into();
    let mut h = Md5::new();
    h.update(key);
    h.update(token);
    let iv: [u8; 16] = h.finalize().into();
    let packet = luz_core::miio::encode(&token, 42, 100, &serde_json::json!({"id":1})).unwrap();
    let plain = cbc::Decryptor::<aes::Aes128>::new(&key.into(), &iv.into())
        .decrypt_padded_vec_mut::<Pkcs7>(&packet[32..])
        .unwrap();
    assert_eq!(plain.last(), Some(&0));
}
#[test]
fn legacy_separate_files_are_read_without_writing() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let d = tempfile::tempdir().unwrap();
    let store = luz_core::Store::new(d.path().into());
    std::fs::write(d.path().join("bombilla-ip.txt"), "192.168.1.2").unwrap();
    std::fs::write(
        d.path().join("bombilla-token.dpapi"),
        STANDARD.encode(luz_core::dpapi(b"0123456789abcdef0123456789abcdef", None, false).unwrap()),
    )
    .unwrap();
    let (ip, token) = store.legacy_connection().unwrap().unwrap();
    assert_eq!(ip, "192.168.1.2");
    assert_eq!(token.as_str(), "0123456789abcdef0123456789abcdef");
    assert!(!d.path().join("bombilla.json").exists());
}
#[test]
fn qr_dimensions_and_empty_security_are_rejected() {
    assert!(luz_core::cloud::validate_qr(b"not an image").is_err());
    let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
    png.extend(100000u32.to_be_bytes());
    png.extend(100000u32.to_be_bytes());
    assert!(luz_core::cloud::validate_qr(&png).is_err());
    assert!(luz_core::cloud::encrypted_fields("/test", "{}", "", "AAECAwQFBgcICQoL").is_err());
}
#[test]
fn cloud_redirects_and_late_response_are_bounded() {
    use luz_core::cloud::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    let base = check_url("https://account.xiaomi.com/a").unwrap();
    assert_eq!(
        redirect_target("GET", &base, "/b", 0).unwrap().as_str(),
        "https://account.xiaomi.com/b"
    );
    for (method, location, hop) in [
        ("POST", "/b", 0),
        ("GET", "https://evil.com", 0),
        ("GET", "/b", 3),
    ] {
        assert!(redirect_target(method, &base, location, hop).is_err());
    }
    struct Late<'a>(&'a AtomicBool);
    impl std::io::Read for Late<'_> {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            buf[0] = 1;
            self.0.store(true, Ordering::SeqCst);
            Ok(1)
        }
    }
    let cancel = AtomicBool::new(false);
    assert_eq!(
        read_response(Late(&cancel), &cancel).err().unwrap(),
        "Cancelado"
    );
    let cancel = AtomicBool::new(false);
    assert!(read_response(std::io::repeat(0).take(2 * 1024 * 1024 + 1), &cancel).is_err());
}
#[test]
fn empty_rc4_key_is_an_error_not_a_panic() {
    assert!(luz_core::cloud::rc4(&[], b"text").is_err());
}
