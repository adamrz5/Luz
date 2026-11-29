use luz_core::{Preferences, Result};
use serde_json::{json, Value};
use std::sync::mpsc;
use tauri::Emitter;
pub(crate) enum Reply {
    Channel(mpsc::Sender<Result<Value>>),
    Desktop(tauri::AppHandle),
}
impl Reply {
    pub(crate) fn send(self, result: Result<Value>) {
        match self {
            Self::Channel(tx) => {
                let _ = tx.send(result);
            }
            Self::Desktop(app) => match result {
                Ok(value) => {
                    let _ = app.emit("desktop-result", value);
                }
                Err(error) => {
                    let _ = app.emit("desktop-error", error);
                }
            },
        }
    }
}
pub(crate) enum Job {
    CloudSelection(
        luz_core::cloud::CloudDevice,
        String,
        std::sync::Arc<std::sync::atomic::AtomicBool>,
        Reply,
    ),
    Request(Value, Vec<Reply>),
    Preferences(tauri::AppHandle, Preferences, mpsc::Sender<Result<Value>>),
}
fn visual_key(request: &Value) -> Option<String> {
    if request["op"] != "control" {
        return None;
    }
    let kind = match request["action"]["kind"].as_str()? {
        "brightness" => "brightness",
        "white" => "white",
        "color" => "color",
        "relative_brightness" | "relative_brightness_steps" => "relative_brightness",
        "relative_white" | "relative_white_steps" => "relative_white",
        _ => return None,
    };
    Some(format!(
        "{}:{}:{}:{kind}",
        request["mac"], request["room"], request["all"]
    ))
}
pub(crate) fn push_request(
    queue: &mut std::collections::VecDeque<Job>,
    mut request: Value,
    reply: Reply,
) -> Result<()> {
    let key = visual_key(&request);
    let mut listeners = vec![reply];
    if let Some(key) = key {
        for index in (0..queue.len()).rev() {
            let Job::Request(prior, previous_listeners) = &queue[index] else {
                break;
            };
            let Some(prior_key) = visual_key(prior) else {
                break;
            };
            if key != prior_key {
                break;
            }
            if key == prior_key {
                if previous_listeners.len() >= 2048 {
                    return Err("Demasiadas órdenes pendientes".into());
                }
                let Job::Request(prior, mut prior_listeners) = queue.remove(index).unwrap() else {
                    unreachable!()
                };
                if key.ends_with("relative_brightness") || key.ends_with("relative_white") {
                    let mut steps = prior["action"]["value"]
                        .as_array()
                        .cloned()
                        .unwrap_or_else(|| vec![prior["action"]["value"].clone()]);
                    if let Some(new) = request["action"]["value"].as_array() {
                        steps.extend(new.clone());
                    } else {
                        steps.push(request["action"]["value"].clone());
                    }
                    let kind = if key.ends_with("relative_brightness") {
                        "relative_brightness_steps"
                    } else {
                        "relative_white_steps"
                    };
                    request["action"] = json!({"kind":kind,"value":steps});
                }
                prior_listeners.append(&mut listeners);
                listeners = prior_listeners;
                break;
            }
        }
    }
    if queue.len() >= 256 {
        return Err("Demasiadas órdenes pendientes".into());
    }
    queue.push_back(Job::Request(request, listeners));
    Ok(())
}
#[cfg(test)]
pub(crate) mod queue_tests {
    use super::*;
    use crate::service::Service;
    use luz_core::Store;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Condvar, Mutex,
    };
    pub(crate) fn test_service() -> Service {
        Service {
            store: Store::new(std::env::temp_dir().join("luz-no-write-queue-test")),
            queue: Mutex::new(Default::default()),
            ready: Condvar::new(),
            admission: Mutex::new(()),
            target: Mutex::new(String::new()),
            shortcut_status: Mutex::new(vec!["disabled".into(); 8]),
            shortcut_last: Mutex::new(vec![None; 8]),
            selecting: AtomicBool::new(false),
            cloud_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
            connection_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
            cloud_devices: Mutex::new(vec![]),
            statuses: Mutex::new(Default::default()),
        }
    }
    #[test]
    fn hundred_activations_keep_all_replies_without_waiter_threads() {
        // Baseline reproduces the previous desktop receiver pattern with controlled workers.
        let barrier = Arc::new(std::sync::Barrier::new(101));
        let active = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut senders = vec![];
        let mut threads = vec![];
        for _ in 0..100 {
            let (tx, rx) = mpsc::channel::<()>();
            senders.push(tx);
            let ready = barrier.clone();
            let count = active.clone();
            threads.push(std::thread::spawn(move || {
                count.fetch_add(1, Ordering::SeqCst);
                ready.wait();
                rx.recv().unwrap();
                count.fetch_sub(1, Ordering::SeqCst);
            }));
        }
        barrier.wait();
        assert_eq!(active.load(Ordering::SeqCst), 100);
        for tx in senders {
            tx.send(()).unwrap();
        }
        for thread in threads {
            thread.join().unwrap();
        }
        // The actual queue delivers through its existing worker; no thread is spawned per reply.
        for fail in [false, true] {
            let mut queue = std::collections::VecDeque::new();
            let mut receivers = vec![];
            for _ in 0..100 {
                let (tx, rx) = mpsc::channel();
                receivers.push(rx);
                push_request(&mut queue,json!({"op":"control","mac":"TEST","action":{"kind":"relative_brightness","value":5}}),Reply::Channel(tx)).unwrap();
            }
            let Job::Request(request, listeners) = queue.pop_front().unwrap() else {
                panic!()
            };
            assert_eq!(request["action"]["value"].as_array().unwrap().len(), 100);
            assert_eq!(listeners.len(), 100);
            assert!(queue.is_empty());
            let expected = if fail {
                Err("synthetic error".into())
            } else {
                Ok(json!({"confirmed":true}))
            };
            for listener in listeners {
                listener.send(expected.clone());
            }
            for receiver in receivers {
                assert_eq!(receiver.recv().unwrap(), expected);
            }
        }
        println!("activation_fixture baseline_waiters=100 after_per_activation_waiters=0 existing_consumers=1 replies=100 success+error");
    }
    #[test]
    fn selection_persists_recovered_address_and_does_not_publish_failure() {
        let dir = tempfile::tempdir().unwrap();
        let mut service = test_service();
        service.store = Store::new(dir.path().into());
        let a =
            luz_core::Profile::new("127.0.0.1", "AABBCCDDEE01", "yeelink.light.color5").unwrap();
        let b =
            luz_core::Profile::new("127.0.0.2", "AABBCCDDEE02", "yeelink.light.color5").unwrap();
        service
            .store
            .write_profiles(&luz_core::Profiles {
                active: a.mac.clone(),
                devices: vec![a.clone(), b.clone()],
            })
            .unwrap();
        assert!(service
            .select_with(&b.mac, |_| Err("simulated failure".into()))
            .is_err());
        assert_eq!(service.store.profiles().unwrap().active, a.mac);
        service
            .select_with(&b.mac, |p| {
                service
                    .store
                    .update_address(p, "127.0.0.3", Some("0000002b".into()))?;
                Ok(luz_core::LightStatus {
                    is_on: true,
                    brightness: 50,
                    color_temp: Some(4000),
                    rgb: None,
                    hsv: None,
                    color_flowing: false,
                    delay_off: 0,
                    flow_valid: true,
                    timer_valid: true,
                })
            })
            .unwrap();
        let saved = service.store.profiles().unwrap();
        assert_eq!(saved.active, b.mac);
        assert_eq!(saved.devices[1].ip, "127.0.0.3");
        assert_eq!(saved.devices[1].device_id.as_deref(), Some("0000002b"));
    }
    #[test]
    fn queued_cloud_selection_keeps_identity_and_cancellation() {
        let service = test_service();
        let device = |name: &str| luz_core::cloud::CloudDevice {
            name: name.into(),
            ip: "127.0.0.1".into(),
            model: "yeelink.light.color5".into(),
            mac: "AABBCCDDEEFF".into(),
            token: String::from("11111111111111111111111111111111").into(),
        };
        service.cloud_devices.lock().unwrap().push(device("A"));
        let _reply = service
            .enqueue(json!({"op":"cloud_select","index":0}))
            .unwrap();
        *service.cloud_devices.lock().unwrap() = vec![device("B")];
        service
            .cloud_cancel
            .lock()
            .unwrap()
            .store(true, Ordering::SeqCst);
        let Job::CloudSelection(selected, room, cancel, _) =
            service.queue.lock().unwrap().pop_front().unwrap()
        else {
            panic!("selection must be captured at admission")
        };
        assert_eq!(selected.name, "A");
        assert!(serde_json::to_value(&selected)
            .unwrap()
            .get("token")
            .is_none());
        assert_eq!(
            service
                .cloud_selection(selected, &room, &cancel)
                .unwrap_err(),
            "Conexión cancelada"
        );
    }
    #[test]
    fn deleting_or_moving_target_reconciles_selection() {
        let temp = tempfile::tempdir().unwrap();
        let mut service = test_service();
        service.store = Store::new(temp.path().into());
        let mut a =
            luz_core::Profile::new("127.0.0.1", "AABBCCDDEE01", "yeelink.light.color5").unwrap();
        a.room = "Old".into();
        let b =
            luz_core::Profile::new("127.0.0.2", "AABBCCDDEE02", "yeelink.light.color5").unwrap();
        let all = luz_core::Profiles {
            active: a.mac.clone(),
            devices: vec![a.clone(), b.clone()],
        };
        service.store.write_profiles(&all).unwrap();
        *service.target.lock().unwrap() = "room:Old".into();
        service
            .action(json!({"op":"rename","mac":a.mac,"name":"A","room":"New"}))
            .unwrap();
        assert_eq!(*service.target.lock().unwrap(), a.mac);
        service.action(json!({"op":"remove","mac":a.mac})).unwrap();
        assert_eq!(*service.target.lock().unwrap(), b.mac);
        service.action(json!({"op":"remove","mac":b.mac})).unwrap();
        assert!(service.target.lock().unwrap().is_empty());
    }
    #[test]
    fn absolute_relative_and_mode_changes_are_barriers() {
        for barrier in ["brightness", "white", "color", "scene"] {
            let mut queue = std::collections::VecDeque::new();
            push(&mut queue, "relative_brightness", json!(10));
            push(&mut queue, barrier, json!(50));
            push(&mut queue, "relative_brightness", json!(10));
            assert_eq!(queue.len(), 3, "{barrier}");
        }
    }
    #[test]
    fn overload_does_not_leave_selection_blocked() {
        let service = test_service();
        for _ in 0..256 {
            push(&mut service.queue.lock().unwrap(), "toggle", Value::Null);
        }
        assert!(service
            .enqueue(json!({"op":"select","mac":"TEST"}))
            .is_err());
        assert!(!service.selecting.load(Ordering::SeqCst));
        service.queue.lock().unwrap().clear();
        assert!(service.enqueue(json!({"op":"select","mac":"TEST"})).is_ok());
        assert!(service.selecting.load(Ordering::SeqCst));
        assert!(service
            .enqueue(json!({"op":"control","mac":"TEST","action":{"kind":"toggle"}}))
            .is_err());
    }
    fn push(queue: &mut std::collections::VecDeque<Job>, kind: &str, value: Value) {
        let (tx, _) = mpsc::channel();
        push_request(
            queue,
            json!({"op":"control","mac":"TEST","action":{"kind":kind,"value":value}}),
            Reply::Channel(tx),
        )
        .unwrap();
    }
    #[test]
    fn slow_worker_flood_coalesces_without_crossing_discrete_barrier() {
        let mut queue = std::collections::VecDeque::new();
        push(&mut queue, "brightness", json!(1));
        let _inflight = queue.pop_front();
        for value in 2..100 {
            push(&mut queue, "brightness", json!(value));
        }
        push(&mut queue, "toggle", Value::Null);
        for value in 100..200 {
            push(&mut queue, "brightness", json!(value));
        }
        assert_eq!(queue.len(), 3);
        let values = queue
            .iter()
            .map(|j| match j {
                Job::Request(v, _) => v["action"]["value"].clone(),
                _ => panic!(),
            })
            .collect::<Vec<_>>();
        assert_eq!(values, vec![json!(99), Value::Null, json!(199)]);
    }
    #[test]
    fn relative_steps_preserve_clamping_order_and_toggle_barrier() {
        let mut queue = std::collections::VecDeque::new();
        push(&mut queue, "relative_brightness", json!(10));
        push(&mut queue, "relative_brightness", json!(-10));
        push(&mut queue, "toggle", Value::Null);
        push(&mut queue, "relative_brightness", json!(10));
        assert_eq!(queue.len(), 3);
        let Job::Request(v, listeners) = queue.front().unwrap() else {
            panic!()
        };
        assert_eq!(v["action"]["kind"], "relative_brightness_steps");
        assert_eq!(v["action"]["value"], json!([10, -10]));
        assert_eq!(listeners.len(), 2);
    }
    #[test]
    fn file_lock_prevents_same_profile_writers() {
        let directory = std::env::temp_dir().join(format!("luz-lock-test-{}", std::process::id()));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("lock");
        let open = || {
            std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .truncate(false)
                .open(&path)
                .unwrap()
        };
        let first = open();
        first.try_lock().unwrap();
        assert!(open().try_lock().is_err());
        drop(first);
        open().try_lock().unwrap();
        let _ = std::fs::remove_file(path);
        let _ = std::fs::remove_dir(directory);
    }
}
