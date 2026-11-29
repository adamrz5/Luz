use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyIvInit};
use md5::{Digest, Md5};
use serde_json::{json, Value};
use std::{
    net::UdpSocket,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        Arc,
    },
    time::{Duration, Instant},
};
#[allow(dead_code)] // Each consumer uses only its relevant controls from this shared fixture.
pub struct Bulb {
    stop: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
    pub reads: Arc<AtomicUsize>,
    pub truncated: Arc<AtomicBool>,
    pub transition_ms: Arc<AtomicUsize>,
    pub white_writes: Arc<AtomicUsize>,
    pub reject_white: Arc<AtomicBool>,
}
impl Bulb {
    pub fn start(ip: &str, id: u32, mono: bool, delay: Duration) -> Self {
        let socket = UdpSocket::bind((ip, 54321)).expect("synthetic loopback UDP port");
        assert!(socket.local_addr().unwrap().ip().is_loopback());
        socket
            .set_read_timeout(Some(Duration::from_millis(50)))
            .unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = stop.clone();
        let reads = Arc::new(AtomicUsize::new(0));
        let count = reads.clone();
        let truncated = Arc::new(AtomicBool::new(false));
        let short = truncated.clone();
        let transition_ms = Arc::new(AtomicUsize::new(0));
        let transition = transition_ms.clone();
        let white_writes = Arc::new(AtomicUsize::new(0));
        let writes = white_writes.clone();
        let reject_white = Arc::new(AtomicBool::new(false));
        let reject = reject_white.clone();
        let thread = std::thread::spawn(move || {
            let token = [if mono { 0x22 } else { 0x11 }; 16];
            let key: [u8; 16] = Md5::digest(token).into();
            let mut digest = Md5::new();
            digest.update(key);
            digest.update(token);
            let iv: [u8; 16] = digest.finalize().into();
            let mut timestamp = 100u32;
            let mut power = "on".to_string();
            let mut brightness = 50u64;
            let mut ct = 4000u64;
            let mut changing_white: Option<(Instant, u64)> = None;
            let mut rgb = 0xff0000u64;
            let mut mode = 2;
            let mut flowing = 0;
            let mut timer = 0u64;
            let mut bytes = [0u8; 4097];
            while !stopped.load(Ordering::SeqCst) {
                let Ok((n, peer)) = socket.recv_from(&mut bytes) else {
                    continue;
                };
                if !peer.ip().is_loopback() {
                    continue;
                }
                if n == 32 {
                    let mut response = [0u8; 32];
                    response[..4].copy_from_slice(&[0x21, 0x31, 0, 32]);
                    response[8..12].copy_from_slice(&id.to_be_bytes());
                    response[12..16].copy_from_slice(&timestamp.to_be_bytes());
                    let _ = socket.send_to(&response, peer);
                    continue;
                }
                if n < 48 {
                    continue;
                }
                let Ok(clear) = cbc::Decryptor::<aes::Aes128>::new(&key.into(), &iv.into())
                    .decrypt_padded_vec_mut::<Pkcs7>(&bytes[32..n])
                else {
                    continue;
                };
                let Ok(message) =
                    serde_json::from_slice::<Value>(clear.strip_suffix(&[0]).unwrap_or(&clear))
                else {
                    continue;
                };
                let params = &message["params"];
                let method = message["method"].as_str().unwrap_or("");
                let rejected = method == "set_ct_abx" && reject.load(Ordering::SeqCst);
                let result = match method {
                    "miIO.info" => {
                        json!({"model":if mono{"yeelink.light.mono1"}else{"yeelink.light.color5"},"mac":if mono{"AA:BB:CC:DD:EE:02"}else{"AA:BB:CC:DD:EE:01"}})
                    }
                    "get_prop" => {
                        count.fetch_add(1, Ordering::SeqCst);
                        std::thread::sleep(delay);
                        if let Some((ready, target)) = changing_white {
                            if Instant::now() >= ready {
                                ct = target;
                                changing_white = None;
                            }
                        }
                        if short.load(Ordering::SeqCst) {
                            json!(["on"])
                        } else {
                            Value::Array(
                                params
                                    .as_array()
                                    .unwrap()
                                    .iter()
                                    .map(|key| match key.as_str().unwrap() {
                                        "power" => json!(power),
                                        "bright" => json!(brightness),
                                        "color_mode" => json!(mode),
                                        "ct" => json!(ct),
                                        "rgb" => json!(rgb),
                                        "hue" => json!(0),
                                        "sat" => json!(100),
                                        "flowing" => json!(flowing),
                                        "delayoff" => json!(timer),
                                        _ => Value::Null,
                                    })
                                    .collect(),
                            )
                        }
                    }
                    "set_power" => {
                        power = params[0].as_str().unwrap().into();
                        json!(["ok"])
                    }
                    "set_bright" => {
                        brightness = params[0].as_u64().unwrap();
                        json!(["ok"])
                    }
                    "set_ct_abx" => {
                        writes.fetch_add(1, Ordering::SeqCst);
                        if !rejected {
                            let target = params[0].as_u64().unwrap();
                            let duration = transition.load(Ordering::SeqCst);
                            if duration == 0 {
                                ct = target;
                            } else {
                                ct = (ct + target) / 2;
                                changing_white = Some((
                                    Instant::now() + Duration::from_millis(duration as u64),
                                    target,
                                ));
                            }
                            mode = 2;
                        }
                        json!(["ok"])
                    }
                    "set_rgb" => {
                        rgb = params[0].as_u64().unwrap();
                        mode = 1;
                        json!(["ok"])
                    }
                    "start_cf" => {
                        flowing = 1;
                        json!(["ok"])
                    }
                    "stop_cf" => {
                        flowing = 0;
                        json!(["ok"])
                    }
                    "cron_add" => {
                        timer = params[1].as_u64().unwrap();
                        json!(["ok"])
                    }
                    "cron_del" => {
                        timer = 0;
                        json!(["ok"])
                    }
                    _ => continue,
                };
                timestamp += 1;
                let reply = luz_core::miio::encode(
                    &token,
                    id,
                    timestamp,
                    &if rejected {
                        json!({"id":message["id"],"error":{"code":-1,"message":"synthetic rejection"}})
                    } else {
                        json!({"id":message["id"],"result":result})
                    },
                )
                .unwrap();
                let _ = socket.send_to(&reply, peer);
            }
        });
        Self {
            stop,
            thread: Some(thread),
            reads,
            truncated,
            transition_ms,
            white_writes,
            reject_white,
        }
    }
}
impl Drop for Bulb {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            thread.join().unwrap();
        }
    }
}
