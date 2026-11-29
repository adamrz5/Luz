#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod commands;
mod desktop;
#[cfg(windows)]
mod instance;
mod queue;
mod service;
use desktop::{desktop_action, register_shortcuts, tray_menu};
use luz_core::{DiagnosticEvent, Store};
use queue::Job;
use service::Service;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Condvar, Mutex,
};
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};
fn main() {
    let store = match Store::standard() {
        Ok(s) => s,
        Err(e) => {
            eprintln!("{e}");
            return;
        }
    };
    if std::fs::create_dir_all(&store.directory).is_err() {
        return;
    }
    let Ok(instance_lock) = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(store.directory.join("luz-rust.lock"))
    else {
        return;
    };
    if instance_lock.try_lock().is_err() {
        #[cfg(windows)]
        let _ =
            instance::signal_existing(&store.directory, std::env::args().any(|a| a == "--oculto"));
        return;
    }
    #[cfg(windows)]
    let activation = match instance::Activation::create(&store.directory) {
        Ok(event) => Arc::new(event),
        Err(_) => return,
    };
    #[cfg(windows)]
    let setup_activation = activation.clone();
    let service = Arc::new(Service {
        store,
        queue: Mutex::new(Default::default()),
        ready: Condvar::new(),
        admission: Mutex::new(()),
        target: Mutex::new(String::new()),
        shortcut_status: Mutex::new(vec!["unregistered".into(); 8]),
        shortcut_last: Mutex::new(vec![None; 8]),
        selecting: AtomicBool::new(false),
        cloud_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
        connection_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
        cloud_devices: Mutex::new(vec![]),
        statuses: Mutex::new(Default::default()),
    });
    let worker = service.clone();
    std::thread::spawn(move || loop {
        let job = {
            let mut queue = worker.queue.lock().unwrap();
            while queue.is_empty() {
                queue = worker.ready.wait(queue).unwrap();
            }
            queue.pop_front().unwrap()
        };
        match job {
            Job::CloudSelection(device, room, cancelled, reply) => {
                let result = worker.cloud_selection(device, &room, &cancelled);
                worker.selecting.store(false, Ordering::SeqCst);
                reply.send(result);
            }
            Job::Request(request, reply) => {
                let selecting = ["select", "select_target", "connect", "cloud_select"]
                    .contains(&request["op"].as_str().unwrap_or(""));
                let operation = request["op"].as_str().unwrap_or("").to_owned();
                let result = worker.action(request);
                let success = result
                    .as_ref()
                    .map(|value| {
                        operation != "control"
                            || value.as_array().is_some_and(|outcomes| {
                                outcomes.iter().all(|o| o["error"].is_null())
                            })
                    })
                    .unwrap_or(false);
                let event = match (operation.as_str(), success) {
                    ("connect" | "select" | "cloud_select" | "migrate_legacy", true) => {
                        Some(DiagnosticEvent::ConnectionOk)
                    }
                    ("connect" | "select" | "cloud_select" | "migrate_legacy", false) => {
                        Some(DiagnosticEvent::ConnectionFailed)
                    }
                    ("control", true) => Some(DiagnosticEvent::CommandOk),
                    ("control", false) => Some(DiagnosticEvent::CommandFailed),
                    ("discover", _) => Some(DiagnosticEvent::Discovery),
                    _ => None,
                };
                if let Some(event) = event {
                    let _ = worker.store.record_event(event);
                }
                if selecting {
                    worker.selecting.store(false, Ordering::SeqCst);
                }
                for listener in reply {
                    listener.send(result.clone());
                }
            }
            Job::Preferences(app, prefs, reply) => {
                let _ = reply.send(desktop::persist_preferences(&app, &worker, &prefs));
            }
        }
    });
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(service)
        .invoke_handler(tauri::generate_handler![
            commands::call,
            commands::start_cloud,
            commands::cancel_cloud,
            commands::save_preferences,
            commands::export_file
        ])
        .setup(move |app| {
            #[cfg(windows)]
            setup_activation.listen(app.handle().clone());
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = window.current_monitor() {
                    let scale = monitor.scale_factor();
                    let mut width =
                        (monitor.size().width as f64 / scale - 40.0).clamp(360.0, 1120.0);
                    let mut height =
                        (monitor.size().height as f64 / scale - 80.0).clamp(360.0, 800.0);
                    if std::env::var_os("LUZ_DISABLE_DESKTOP").is_some() {
                        if let Ok(size) = std::env::var("LUZ_TEST_WINDOW") {
                            if let Some((w, h)) = size.split_once('x') {
                                if let (Ok(w), Ok(h)) = (w.parse::<f64>(), h.parse::<f64>()) {
                                    width = w.max(360.0);
                                    height = h.max(360.0);
                                }
                            }
                        }
                    }
                    let _ = window.set_size(tauri::LogicalSize::new(width, height));
                    let _ = window.center();
                }
                if std::env::args().any(|a| a == "--oculto") {
                    let _ = window.hide();
                }
            }
            let menu = tray_menu(app.handle())?;
            let mut tray = TrayIconBuilder::with_id("luz")
                .tooltip("Luz")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "toggle" => desktop_action(app, 0),
                    "scene1" => desktop_action(app, 1),
                    "scene2" => desktop_action(app, 2),
                    "scene3" => desktop_action(app, 3),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            let prefs = app
                .state::<Arc<Service>>()
                .store
                .preferences()
                .unwrap_or_default();
            if let Err(error) =
                register_shortcuts(app.handle(), &prefs, desktop::RegistrationMode::Startup)
            {
                let _ = app.emit("desktop-error", error);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let service = window.state::<Arc<Service>>();
                if let Ok(cancel) = service.cloud_cancel.lock() {
                    cancel.store(true, Ordering::SeqCst);
                }
                if service
                    .store
                    .preferences()
                    .map(|p| p.close_to_tray)
                    .unwrap_or(true)
                {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Luz");
    #[cfg(windows)]
    drop(activation);
}
